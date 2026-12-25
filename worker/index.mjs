const github = 'https://api.github.com';
const oauth = 'https://github.com/login/oauth';
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const options = { fit: ['nicht', 'teil', 'voll'], relevance: ['keine', 'gering', 'hoch'] };
const hour = 60 * 60 * 1000;

const validCard = id => /^mission-[1-9]\d{0,2}$/.test(id) && Number(id.slice(8)) <= 991;
export function validVote(vote) {
  return Boolean(vote && (Object.entries(options).every(([key, values]) => values.includes(vote[key])) ||
    Object.keys(options).every(key => Number.isInteger(vote[key]) && vote[key] >= 0 && vote[key] <= 100)));
}

function git(path, token, init = {}) {
  return fetch(`${github}${path}`, { ...init, headers: {
    Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
    'User-Agent': 'dialog-swipe', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json'
  } });
}

async function signature(payload, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload))));
}

async function session(token, secret) {
  const match = /^(\d+\.[\w-]+\.\d+(?:\.\d+)?)\.([a-f0-9]{64})$/.exec(token || '');
  if (!match) return null;
  const expected = await signature(match[1], secret);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ match[2].charCodeAt(i);
  const [id, login, expires, limit] = match[1].split('.');
  const deadline = Number(limit ?? expires);
  return difference === 0 && Number(expires) > Date.now() && deadline >= Number(expires)
    ? { id, login, expires: Number(expires), deadline } : null;
}

async function issueSession(id, login, deadline, secret) {
  const payload = `${id}.${login}.${Math.min(Date.now() + 4 * hour, deadline)}.${deadline}`;
  return `${payload}.${await signature(payload, secret)}`;
}

async function readVotes(path, token) {
  const result = await git(path, token);
  if (result.status === 404) return { votes: {}, sha: undefined };
  if (!result.ok) throw new Error(`GitHub read: ${result.status}`);
  const { content, sha } = await result.json();
  const votes = JSON.parse(atob(content));
  if (!votes || Array.isArray(votes) || typeof votes !== 'object' ||
      Object.entries(votes).some(([id, vote]) => !validCard(id) || !validVote(vote))) throw new Error('Invalid stored votes');
  return { votes, sha };
}

export default {
  async fetch(request, env) {
    const app = new URL(env.APP_URL);
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const cors = { 'Cache-Control': 'no-store', Vary: 'Origin',
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
    if (origin === app.origin) {
      cors['Access-Control-Allow-Origin'] = origin;
      cors['Access-Control-Expose-Headers'] = 'X-Dialog-Session';
    }
    const reply = (data, status = 200) => Response.json(data, { status, headers: cors });
    const redirect = (location, cookie) => new Response(null, { status: 303, headers: {
      ...cors, Location: location, ...(cookie ? { 'Set-Cookie': cookie } : {})
    } });
    const callback = new URL('/callback', url.origin).href;

    try {
      if (request.method === 'OPTIONS' && origin === app.origin) return new Response(null, { status: 204, headers: {
        ...cors, 'Access-Control-Allow-Methods': 'GET, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type'
      } });
      if (!env.OAUTH_CLIENT_ID || !env.OAUTH_CLIENT_SECRET || !env.RESULTS_TOKEN || !env.SESSION_SECRET) {
        return reply({ error: 'Storage is not configured' }, 503);
      }
      if (request.method === 'GET' && url.pathname === '/login') {
        const nonce = url.searchParams.get('nonce');
        if (!/^[a-f0-9]{64}$/.test(nonce || '')) return reply({ error: 'Invalid nonce' }, 400);
        const state = `${random()}.${nonce}`;
        const target = new URL(`${oauth}/authorize`);
        target.search = new URLSearchParams({ client_id: env.OAUTH_CLIENT_ID, redirect_uri: callback, state });
        return redirect(target.href, `__Host-dialog-state=${state}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`);
      }
      if (request.method === 'GET' && url.pathname === '/callback') {
        const expired = '__Host-dialog-state=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax';
        const state = url.searchParams.get('state');
        const cookie = /(?:^|;\s*)__Host-dialog-state=([^;]+)/.exec(request.headers.get('Cookie') || '')?.[1];
        if (!state || state !== cookie || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(state) || !url.searchParams.get('code')) {
          return redirect(`${app.href}#login-error`, expired);
        }
        const response = await fetch(`${oauth}/access_token`, { method: 'POST', headers: { Accept: 'application/json' },
          body: new URLSearchParams({ client_id: env.OAUTH_CLIENT_ID, client_secret: env.OAUTH_CLIENT_SECRET,
            code: url.searchParams.get('code'), redirect_uri: callback }) });
        const { access_token: token } = await response.json();
        if (!response.ok || !token) return redirect(`${app.href}#login-error`, expired);
        const user = await git('/user', token);
        if (!user.ok) return redirect(`${app.href}#login-error`, expired);
        const { id, login } = await user.json();
        if (!Number.isSafeInteger(id) || !/^[\w-]+$/.test(login)) return redirect(`${app.href}#login-error`, expired);
        const signed = await issueSession(id, login, Date.now() + 24 * hour, env.SESSION_SECRET);
        return redirect(`${app.href}#${new URLSearchParams({ session: signed, nonce: state.split('.')[1] })}`, expired);
      }
      if (origin !== app.origin) return reply({ error: 'Origin not allowed' }, 403);
      const user = await session(/^Bearer (.+)$/.exec(request.headers.get('Authorization') || '')?.[1], env.SESSION_SECRET);
      if (!user) return reply({ error: 'Sign in again' }, 401);
      const success = async data => {
        if (user.expires - Date.now() <= hour && user.deadline > user.expires) {
          cors['X-Dialog-Session'] = await issueSession(user.id, user.login, user.deadline, env.SESSION_SECRET);
        }
        return reply(data);
      };
      const repository = await git(`/repos/${env.RESULTS_REPO}`, env.RESULTS_TOKEN);
      if (!repository.ok || !(await repository.json()).private) throw new Error('Private results repository unavailable');
      const route = /^\/votes(?:-v[23])?(?=\/|$)/.exec(url.pathname)?.[0];
      if (!route) return reply({ error: 'Not found' }, 404);
      const path = `/repos/${env.RESULTS_REPO}/contents${route}/${user.id}.json`;
      if (request.method === 'GET' && url.pathname === route) {
        const { votes } = await readVotes(path, env.RESULTS_TOKEN);
        return success({ id: user.id, login: user.login, votes });
      }
      if (request.method === 'PUT' && url.pathname.startsWith(`${route}/`)) {
        const card = url.pathname.slice(route.length + 1);
        if (!validCard(card)) return reply({ error: 'Invalid card' }, 400);
        const body = await request.text();
        if (body.length > 200) return reply({ error: 'Invalid vote' }, 400);
        let vote;
        try { vote = JSON.parse(body); } catch { return reply({ error: 'Invalid vote' }, 400); }
        if (!validVote(vote)) return reply({ error: 'Invalid vote' }, 400);
        for (let attempt = 0; attempt < 3; attempt++) {
          const { votes, sha } = await readVotes(path, env.RESULTS_TOKEN);
          if (Object.hasOwn(votes, card)) return success(votes[card]);
          const saved = { fit: vote.fit, relevance: vote.relevance };
          votes[card] = saved;
          const write = await git(path, env.RESULTS_TOKEN, { method: 'PUT', body: JSON.stringify({
            message: 'Save Dialog Swipe vote', content: btoa(JSON.stringify(votes)), sha
          }) });
          if (write.ok) return success(saved);
          if (![409, 422].includes(write.status)) throw new Error(`GitHub write: ${write.status}`);
        }
        return reply({ error: 'Please retry' }, 503);
      }
      return reply({ error: 'Not found' }, 404);
    } catch (error) {
      console.error('Storage request failed:', error.message);
      return reply({ error: 'Storage unavailable' }, 502);
    }
  }
};
