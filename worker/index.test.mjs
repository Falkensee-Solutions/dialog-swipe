import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './index.mjs';

const env = {
  APP_URL: 'https://example.com/game/', RESULTS_REPO: 'owner/private',
  OAUTH_CLIENT_ID: 'test-client', OAUTH_CLIENT_SECRET: 'test-secret',
  RESULTS_TOKEN: 'fake-token', SESSION_SECRET: 'test-session-secret'
};
const backend = 'https://api.example.org';

test('signs in, stores both judgments under the GitHub ID, and resumes without overwriting', async t => {
  const issued = Date.now();
  let now = issued;
  t.mock.method(Date, 'now', () => now);
  const files = new Map();
  let writes = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/access_token')) return Response.json({ access_token: 'fake-login' });
    if (url.endsWith('/user')) return Response.json({ id: 42, login: 'player' });
    if (url.endsWith('/repos/owner/private')) return Response.json({ private: true });
    assert.match(url, /\/owner\/private\/contents\/votes(?:-v[23])?\/42\.json$/);
    if (init.method === 'PUT') {
      writes++;
      files.set(url, { content: JSON.parse(init.body).content, sha: 'test-sha' });
      return Response.json({});
    }
    return files.has(url) ? Response.json(files.get(url)) : new Response(null, { status: 404 });
  });

  const nonce = 'a'.repeat(64);
  const login = await worker.fetch(new Request(`${backend}/login?nonce=${nonce}`), env);
  const state = new URL(login.headers.get('Location')).searchParams.get('state');
  const callback = `${backend}/callback?code=code&state=${state}`;
  const denied = await worker.fetch(new Request(callback), env);
  assert.match(denied.headers.get('Location'), /#login-error$/);
  const auth = await worker.fetch(new Request(callback, {
    headers: { Cookie: login.headers.get('Set-Cookie').split(';')[0] }
  }), env);
  const token = new URLSearchParams(new URL(auth.headers.get('Location')).hash.slice(1)).get('session');
  const call = (path, { method = 'GET', vote, bearer = token } = {}) => worker.fetch(new Request(`${backend}${path}`, {
    method, headers: { Origin: 'https://example.com', Authorization: `Bearer ${bearer}` },
    body: vote ? JSON.stringify(vote) : undefined
  }), env);
  assert.equal((await call('/votes', { bearer: `${token}a` })).status, 401);
  assert.deepEqual(await (await call('/votes')).json(), { id: '42', login: 'player', votes: {} });
  assert.equal((await call('/votes/mission-992', { method: 'PUT', vote: { fit: 'teil', relevance: 'hoch' } })).status, 400);
  const vote = { fit: 'teil', relevance: 'hoch' };
  assert.deepEqual(await (await call('/votes/mission-1', { method: 'PUT', vote })).json(), vote);
  assert.deepEqual(await (await call('/votes/mission-1', { method: 'PUT', vote: { fit: 'voll', relevance: 'keine' } })).json(), vote);
  assert.equal(writes, 1);
  assert.equal((await call('/votes/mission-2', { method: 'PUT', vote: { fit: 101, relevance: 40 } })).status, 400);
  const points = { fit: 73, relevance: 0 };
  assert.deepEqual(await (await call('/votes/mission-2', { method: 'PUT', vote: points })).json(), points);
  assert.deepEqual(await (await call('/votes')).json(), { id: '42', login: 'player', votes: { 'mission-1': vote, 'mission-2': points } });
  assert.deepEqual(await (await call('/votes-v2')).json(), { id: '42', login: 'player', votes: {} });
  assert.deepEqual(await (await call('/votes-v2/mission-1', { method: 'PUT', vote: points })).json(), points);
  assert.deepEqual(await (await call('/votes-v2')).json(), { id: '42', login: 'player', votes: { 'mission-1': points } });
  assert.deepEqual((await (await call('/votes')).json()).votes['mission-1'], vote);
  assert.deepEqual((await (await call('/votes-v3')).json()).votes, {});
  assert.deepEqual(await (await call('/votes-v3/mission-1', { method: 'PUT', vote: { fit: 100, relevance: 12 } })).json(), { fit: 100, relevance: 12 });
  assert.deepEqual((await (await call('/votes-v2')).json()).votes['mission-1'], points);

  const hour = 3600000;
  assert.equal((await call('/votes-v3')).headers.get('X-Dialog-Session'), null);
  now = issued + 3.5 * hour;
  const renewed = (await call('/votes-v3')).headers.get('X-Dialog-Session');
  assert.ok(renewed && renewed !== token);
  now = issued + 4 * hour;
  assert.equal((await call('/votes-v3')).status, 401);
  assert.equal((await call('/votes-v3', { bearer: renewed })).status, 200);
  let active = renewed;
  for (const elapsed of [7, 10.5, 14, 17.5, 21]) {
    now = issued + elapsed * hour;
    active = (await call('/votes-v3', { bearer: active })).headers.get('X-Dialog-Session');
    assert.ok(active);
  }
  now = issued + 24 * hour;
  assert.equal((await call('/votes-v3', { bearer: active })).status, 401);
});
