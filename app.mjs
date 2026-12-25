import { decisionPosition, dimensions as missionDimensions, legacyDimensions, swipeDirection, parseDeck, applyMissionScores, splitText, votePosition } from './game.mjs?v=10';

const el = id => document.getElementById(id);
const percent = new Intl.NumberFormat('de', { style: 'percent', maximumFractionDigits: 1 });
const points = new Intl.NumberFormat('de', { maximumFractionDigits: 1 });
const api = document.querySelector('meta[name="results-api"]').content;
const publicSource = 'Öffentliches Missionsdeck';
const demo = JSON.stringify({ version: 1, cards: [
  { id: '1', chapter: 'Zusammenarbeit', text: 'Wir teilen, was wir gelernt haben, auch wenn der erste Versuch nicht geklappt hat.', model: { fit: { nicht: .04, teil: .13, voll: .83 }, relevance: { keine: .07, gering: .17, hoch: .76 } } },
  { id: '2', chapter: 'Verantwortung', text: 'Wir hören Rückmeldungen an, aber nur wenn sie unseren Plan bestätigen.', model: { fit: { nicht: .81, teil: .14, voll: .05 }, relevance: { keine: .11, gering: .19, hoch: .70 } } },
  { id: '3', chapter: 'Perspektiven', text: 'Wir nehmen uns Zeit für neue Ideen, solange der bisherige Ablauf unverändert bleibt.', model: { fit: { nicht: .22, teil: .61, voll: .17 }, relevance: { keine: .13, gering: .58, hoch: .29 } } }
] });

let cards, source, index, answers, totals, dimensions;
let glyphs, shown, remaining, last, frame, gesture;
let lastTap, ignoreClick;
let importId = 0;
let publicDeck, account, syncing = false, syncTimer;
let syncError = '';
let session = '';

const votesRoute = '/votes-v3';
const returningKey = 'dialog-swipe:returning-account';
const autoNextKey = 'dialog-swipe:auto-next';
const info = el('setup');
const autoNext = el('auto-next');
let nextTimer;
const cacheKey = 'dialog-swipe:/votes-v3:account:';
const renewLogin = el('renew-login');

function storeSession(value) {
  sessionStorage.setItem('dialog-session', value);
  session = value;
  renewLogin.hidden = true;
}

function scheduleNext() {
  clearTimeout(nextTimer);
  if (autoNext.checked && !info.open && !document.hidden && !el('next').hidden && !el('round').hidden) {
    nextTimer = setTimeout(() => el('next').click(), 2000);
  }
}

autoNext.checked = localStorage.getItem(autoNextKey) === '1';
autoNext.addEventListener('change', () => localStorage.setItem(autoNextKey, autoNext.checked ? '1' : '0'));
el('open-info').onclick = () => { info.showModal(); scheduleNext(); };
el('close-info').onclick = () => info.close();
info.addEventListener('close', scheduleNext);
document.addEventListener('visibilitychange', scheduleNext);

async function requestVotes(path = votesRoute, vote) {
  const response = await fetch(`${api}${path}`, {
    method: vote ? 'PUT' : 'GET', keepalive: Boolean(vote),
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${session}`, ...(vote ? { 'Content-Type': 'application/json' } : {}) },
    body: vote ? JSON.stringify(vote) : undefined
  });
  if (!response.ok) {
    if (response.status === 401) {
      session = '';
      sessionStorage.removeItem('dialog-session');
      el('login').hidden = false;
      renewLogin.hidden = false;
      throw new Error('Bitte erneut mit GitHub anmelden.');
    }
    throw new Error('Speicherdienst derzeit nicht erreichbar.');
  }
  const renewed = response.headers.get('X-Dialog-Session');
  if (renewed) storeSession(renewed);
  return response.json();
}

async function connectAccount() {
  if (!api) return;
  el('account').hidden = false;
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has('session') || location.hash === '#login-error') {
    history.replaceState(null, '', location.pathname + location.search);
    if (fragment.get('nonce') && fragment.get('nonce') === sessionStorage.getItem('dialog-nonce')) {
      storeSession(fragment.get('session'));
    } else el('account-status').textContent = 'GitHub-Anmeldung fehlgeschlagen.';
    sessionStorage.removeItem('dialog-nonce');
  }
  session = sessionStorage.getItem('dialog-session') || '';
  const previousId = localStorage.getItem(returningKey);
  const cachedId = session ? sessionStorage.getItem('dialog-verified-id') : previousId;
  try {
    if (session && navigator.onLine) account = await requestVotes();
    else if (session) throw new Error('Keine Internetverbindung.');
    else if (previousId) throw new Error('Bitte mit GitHub anmelden, um mit GitHub zu synchronisieren.');
    else return;
    if (typeof account?.id !== 'string' || !/^\d+$/.test(account.id) ||
        !account.votes || typeof account.votes !== 'object' || Array.isArray(account.votes)) {
      throw new Error('Die GitHub-Kontodaten konnten nicht bestätigt werden.');
    }
    sessionStorage.setItem('dialog-verified-id', account.id);
    localStorage.setItem(returningKey, account.id);
    cacheAccount();
  } catch (error) {
    account = cachedId ? JSON.parse(localStorage.getItem(cacheKey + cachedId)) : null;
    if (!account) throw error;
    el('logout').hidden = false;
    if (!session) renewLogin.hidden = false;
    el('account-status').textContent = `${error.message} Du spielst mit deinem lokalen Stand weiter.`;
    return;
  }
  el('account-status').textContent = `Angemeldet als @${account.login}. Urteile zum Missionsdeck werden privat gespeichert.`;
  el('login').hidden = true;
  el('logout').hidden = false;
}

function login() {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('dialog-nonce', nonce);
  sessionStorage.removeItem('dialog-session');
  sessionStorage.removeItem('dialog-verified-id');
  location.assign(`${api}/login?nonce=${nonce}`);
}
el('login').onclick = el('resume-login').onclick = login;
renewLogin.onclick = login;
el('reload-progress').onclick = () => location.reload();
el('play-guest').onclick = () => {
  account = null;
  el('progress-recovery').hidden = true;
  start(playableDeck(), publicSource);
};
el('logout').onclick = () => {
  sessionStorage.removeItem('dialog-session');
  sessionStorage.removeItem('dialog-verified-id');
  localStorage.removeItem(returningKey);
  location.reload();
};

function pendingKey(id) {
  return `dialog-swipe:${votesRoute}:${account.id}:${id}`;
}

function cacheAccount() {
  localStorage.setItem(cacheKey + account.id, JSON.stringify(account));
}

async function syncVote(id, vote) {
  const saved = await requestVotes(`${votesRoute}/${id}`, vote);
  if (!saved || missionDimensions.some(({ key, options }) => votePosition(saved[key], options) === null)) {
    throw new Error('Ungültige Speicherbestätigung.');
  }
  account.votes[id] = saved;
  cacheAccount();
  localStorage.removeItem(pendingKey(id));
  return saved;
}

async function syncPendingVotes() {
  if (syncing || !account || !session || !navigator.onLine) return;
  clearTimeout(syncTimer);
  syncTimer = undefined;
  syncing = true;
  try {
    for (const { id } of publicDeck) {
      const key = pendingKey(id);
      const value = localStorage.getItem(key);
      if (value === null) continue;
      if (Object.hasOwn(account.votes, id)) localStorage.removeItem(key);
      else await syncVote(id, JSON.parse(value));
      updateSavedSummary();
    }
    syncError = '';
  } catch (error) {
    syncError = error.message;
    if (session) syncTimer = setTimeout(() => {
      syncTimer = undefined;
      syncPendingVotes();
    }, 15000);
  } finally {
    syncing = false;
    updateSavedCount();
  }
}
window.addEventListener('online', syncPendingVotes);
window.addEventListener('pageshow', syncPendingVotes);

function updateSavedSummary() {
  if (!account || !publicDeck) return;
  const rated = publicDeck.filter(card => Object.hasOwn(account.votes, card.id));
  const stats = missionDimensions.filter(dimension => !dimension.personal).map(dimension => {
    const gaps = rated.map(card => gap(card, dimension, account.votes[card.id][dimension.key])).filter(value => value !== null);
    return formatAverage(dimension.label, gaps);
  });
  el('saved-summary').textContent = `${rated.length}/${publicDeck.length} Karten gespeichert. ${stats.join(' · ')}`;
  updateSavedCount();
}

function updateSavedCount() {
  const count = account ? publicDeck.filter(({ id }) => Object.hasOwn(account.votes, id)).length : 0;
  const pending = account ? publicDeck.filter(({ id }) => !Object.hasOwn(account.votes, id) && localStorage.getItem(pendingKey(id)) !== null).length : 0;
  el('saved-count').textContent = source !== publicSource ? '' : account
    ? ` · ${count} auf GitHub gespeichert` : ' · Gast: nicht gespeichert';
  el('saved-count').classList.toggle('sync-warning', source === publicSource && pending > 10);
  el('sync-status').textContent = source === publicSource && pending
    ? `${pending} lokal vorgemerkt${pending > 10 ? ' – bitte bald mit dem Internet verbinden.' : ''}${syncError ? ` · ${syncError}` : ''}` : '';
}

function gap(card, { key, options }, vote) {
  const model = decisionPosition(card[key], options);
  const position = votePosition(vote, options);
  return model === null || position === null ? null : Math.abs(position - model);
}

function formatAverage(label, gaps) {
  return gaps.length ? `${label}: Ø ${points.format(gaps.reduce((a, b) => a + b, 0) / gaps.length)} Punkte Abstand` : `${label}: noch kein Vergleich`;
}

function playableDeck() {
  return publicDeck.filter(({ id }) => !account || (!Object.hasOwn(account.votes, id) && localStorage.getItem(pendingKey(id)) === null));
}

function start(deck, deckSource) {
  clearTimeout(nextTimer);
  cards = deck;
  source = deckSource;
  dimensions = source === publicSource ? missionDimensions : legacyDimensions;
  index = 0;
  totals = dimensions.map(() => []);
  el('deck').textContent = source;
  el('round').hidden = false;
  el('finished').hidden = true;
  if (cards.length) showCard(false);
  else finishDeck();
}

function showCard(focus = true) {
  cancelAnimationFrame(frame);
  frame = null;
  answers = null;
  gesture = null;
  lastTap = null;
  el('round').classList.remove('showing-results');
  const card = cards[index];
  const deck = source === publicSource ? publicDeck : cards;
  const position = source === publicSource ? deck.findIndex(({ id }) => id === card.id) : index;
  el('progress').textContent = `Karte ${position + 1} / ${deck.length}`;
  updateSavedCount();
  el('chapter').textContent = card.chapter || 'Unsere Mission';
  el('accessible-text').textContent = card.text;
  el('result-title').textContent = 'Dein Urteil';
  el('next').hidden = true;
  el('next').disabled = false;
  el('retry').hidden = true;
  el('save-status').textContent = '';
  el('judgment').hidden = false;
  el('scales').replaceChildren(...dimensions.map(dimension => scale(dimension)));
  el('text').textContent = '';
  el('reading').scrollTop = 0;
  el('reading').classList.remove('expanded');
  glyphs = splitText(card.text);
  shown = remaining = 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) reveal();
  else resume();
  if (focus) {
    el('round').scrollIntoView({ block: 'start' });
    el('chapter').focus({ preventScroll: true });
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function scale({ key, label, options, personal }, vote) {
  const section = element('section', '', 'scale scale-track');
  const heading = element('div', '', 'scale-heading');
  const title = element('h3', label);
  heading.append(title);
  section.append(heading);
  const ticks = element('div', '', 'scale-ticks');
  ticks.append(...options.map(([, name]) => element('span', name)));
  if (vote === undefined) {
    const slider = element('input');
    Object.assign(slider, { type: 'range', min: '0', max: '100', value: '50', id: `position-${key}` });
    slider.setAttribute('aria-label', `${label}: ${options[0][1]} bis ${options[2][1]}`);
    const rail = element('div', '', 'slider-rail');
    const preview = element('span', slider.value, 'slider-preview');
    preview.setAttribute('aria-hidden', 'true');
    preview.hidden = true;
    slider.addEventListener('input', () => {
      preview.textContent = slider.value;
      rail.style.setProperty('--position', `${slider.value}%`);
    });
    rail.append(slider, preview);
    section.append(rail, ticks);
    return section;
  }
  const scores = cards[index][key];
  const you = votePosition(vote, options);
  const model = decisionPosition(scores, options);
  const modelLabel = source.startsWith('Demo') ? 'Demo' : source === publicSource ? 'Decision-1.1' : 'Decision Lines';
  const legend = element('div', '', 'markers');
  legend.append(element('span', `● Du: ${points.format(you)} / 100`, 'marker-you'));
  if (!personal) legend.append(element('span', model === null
    ? `${modelLabel}: ${scores?.offen !== undefined ? 'Nicht beurteilbar' : 'kein Wert'}`
    : `◆ ${modelLabel}: ${points.format(model)} / 100`, 'marker-model'));
  section.append(legend, markerTrack(you, model), ticks);
  if (model !== null) section.append(element('p', `Abstand: ${points.format(Math.abs(you - model))} Punkte`, 'small'));
  if (scores) {
    const details = element('details');
    const list = element('ul');
    list.append(...options.map(([option, name]) => element('li', `${name}: ${percent.format(scores[option])}`)));
    if (scores.offen !== undefined) list.append(element('li', `Nicht beurteilbar: ${percent.format(scores.offen)}`));
    details.append(element('summary', 'Wahrscheinlichkeiten'), list);
    section.append(details);
  }
  return section;
}

function markerTrack(you, model) {
  const track = element('div', '', 'marker-track');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const line = (x1, y1, x2, y2, color, width) => {
    const node = document.createElementNS(svg.namespaceURI, 'line');
    for (const [key, value] of Object.entries({ x1: `${x1}%`, y1, x2: `${x2}%`, y2, stroke: color, 'stroke-width': width })) {
      node.setAttribute(key, value);
    }
    svg.append(node);
  };
  if (model !== null) {
    line(you, 24, model, 24, '#211830', 4);
    line(model, 23, model, 40, '#91dfff', 4);
    const diamond = document.createElementNS(svg.namespaceURI, 'rect');
    diamond.setAttribute('x', `${model}%`);
    diamond.setAttribute('y', '40');
    diamond.setAttribute('width', '8');
    diamond.setAttribute('height', '8');
    diamond.setAttribute('class', 'marker-diamond');
    diamond.setAttribute('fill', '#91dfff');
    svg.append(diamond);
  }
  line(you, 8, you, 25, '#d4ff79', 4);
  const dot = document.createElementNS(svg.namespaceURI, 'circle');
  dot.setAttribute('cx', `${you}%`);
  dot.setAttribute('cy', '8');
  dot.setAttribute('r', '5');
  dot.setAttribute('fill', '#d4ff79');
  svg.append(dot);
  track.append(svg);
  return track;
}

function paint(count) {
  const reading = el('reading');
  const atEnd = reading.scrollHeight - reading.scrollTop - reading.clientHeight <= 2;
  el('text').append(glyphs.slice(shown, count).join(''));
  shown = count;
  if (atEnd) reading.scrollTop = reading.scrollHeight;
}

function step(now) {
  remaining += Math.min(now - last, 100) * Number(el('speed').value) / 1000;
  last = now;
  const count = Math.floor(remaining);
  if (count > 0) {
    remaining -= count;
    paint(Math.min(glyphs.length, shown + count));
  }
  if (shown === glyphs.length) finishReading();
  else frame = requestAnimationFrame(step);
}

function resume() {
  last = performance.now();
  frame = requestAnimationFrame(step);
}

function finishReading() {
  cancelAnimationFrame(frame);
  frame = null;
}

function reveal() {
  paint(glyphs.length);
  finishReading();
}

function judge() {
  if (answers || el('round').hidden) return;
  answers = Object.fromEntries(dimensions.map(({ key }) => [key, el(`position-${key}`).valueAsNumber]));
  reveal();
  el('judgment').hidden = true;
  el('scales').querySelectorAll('input').forEach(input => { input.disabled = true; });
  if (account && source === publicSource) {
    saveVote();
  } else finishVote();
}

function finishVote() {
  if (dimensions.some(({ key, options }) => decisionPosition(cards[index][key], options) !== null)) showComparison();
  else nextCard();
}

function showComparison() {
  el('result-title').textContent = 'Dein Urteil im Vergleich';
  el('scales').replaceChildren(...dimensions.map((dimension, i) => {
    const vote = answers[dimension.key];
    const distance = gap(cards[index], dimension, vote);
    if (distance !== null) totals[i].push(distance);
    return scale(dimension, vote);
  }));
  el('next').textContent = index + 1 === cards.length ? 'Zum Ergebnis →' : 'Nächste Karte →';
  el('next').hidden = false;
  el('round').classList.add('showing-results');
  el('result-title').focus({ preventScroll: true });
  scheduleNext();
}

function saveVote() {
  const { id } = cards[index];
  el('retry').hidden = true;
  try {
    localStorage.setItem(pendingKey(id), JSON.stringify(answers));
  } catch (error) {
    el('save-status').textContent = `Nicht gespeichert. Lokaler Browserspeicher ist nicht verfügbar. ${error.message}`;
    el('retry').hidden = false;
    el('retry').focus();
    return;
  }
  updateSavedCount();
  el('save-status').textContent = '';
  finishVote();
  if (!syncTimer) syncPendingVotes();
}
el('retry').onclick = saveVote;

el('next').addEventListener('click', nextCard);
function nextCard() {
  clearTimeout(nextTimer);
  index++;
  if (index < cards.length) {
    showCard();
    return;
  }
  finishDeck();
}

function finishDeck() {
  const stats = totals.flatMap((gaps, i) => dimensions[i].personal ? [] : [`${formatAverage(dimensions[i].label, gaps)}.`]);
  el('summary').textContent = cards.length ? `${cards.length} Karten gespielt. ${stats.join(' ')}` : 'Alle Missionskarten sind bereits bewertet.';
  el('restart').hidden = Boolean(account && source === publicSource);
  el('round').hidden = true;
  el('finished').hidden = false;
  el('finished-title').focus();
}

el('restart').addEventListener('click', () => {
  start(cards, source);
  el('chapter').focus();
});

el('file').addEventListener('change', async event => {
  const id = ++importId;
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  input.value = '';
  el('error').hidden = true;
  try {
    const deck = parseDeck(await file.text());
    if (id !== importId) return;
    start(deck, 'Lokale Karten');
    info.close();
    el('deck-error').hidden = true;
    el('chapter').focus();
  } catch (error) {
    if (id !== importId) return;
    el('error').textContent = error instanceof SyntaxError
      ? 'Import fehlgeschlagen: Die Datei enthält kein gültiges JSON.'
      : `Import fehlgeschlagen: ${error.message}`;
    el('error').hidden = false;
  }
});

el('speed').addEventListener('input', event => {
  el('speed-value').textContent = `${event.currentTarget.value} Zeichen/s`;
});
el('submit').addEventListener('click', judge);

const round = el('round');
const reading = el('reading');
const ratingArea = el('rating-area');
function activateText() {
  if (shown < glyphs.length) {
    reveal();
    reading.scrollTop = 0;
  } else if (reading.classList.toggle('expanded')) {
    reading.scrollTop = 0;
  }
}
reading.addEventListener('dblclick', event => {
  if (event.sourceCapabilities?.firesTouchEvents || lastTap?.handled) return;
  activateText();
});
reading.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.repeat) return;
  event.preventDefault();
  activateText();
});

round.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  ignoreClick = false;
  if (event.pointerType !== 'touch') lastTap = null;
  const text = reading.contains(event.target);
  if (!text && !ratingArea.contains(event.target)) return;
  if (event.target.closest('input')) return;
  const boundary = el('scales').children[1].getBoundingClientRect().top;
  const key = event.clientY < boundary ? 'fit' : 'relevance';
  const slider = answers || text ? null : el(`position-${key}`);
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
    slider, initial: slider?.valueAsNumber, text, direction: null,
    submit: event.clientY >= innerHeight / 3 && event.clientY < innerHeight * 2 / 3,
    started: performance.now() };
});
round.addEventListener('click', event => {
  if (!ignoreClick || event.detail === 0) return;
  ignoreClick = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
function scrub({ slider, initial }, dx) {
  const change = Math.round(dx * 100 / round.clientWidth);
  slider.valueAsNumber = Math.max(0, Math.min(100, initial + change));
  slider.dispatchEvent(new Event('input'));
}

function previewFor(slider) {
  return slider.parentElement.querySelector('.slider-preview');
}

window.addEventListener('pointermove', event => {
  if (event.pointerId !== gesture?.id || !gesture.slider) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  gesture.direction ??= swipeDirection(dx, dy);
  if (gesture.direction !== 'side') return;
  scrub(gesture, dx);
  previewFor(gesture.slider).hidden = false;
});

window.addEventListener('pointercancel', event => {
  if (event.pointerId !== gesture?.id) return;
  if (gesture.text) lastTap = null;
  if (gesture.slider && gesture.direction === 'side') {
    scrub(gesture, 0);
    previewFor(gesture.slider).hidden = true;
  }
  gesture = null;
});
window.addEventListener('pointerup', event => {
  if (event.pointerId !== gesture?.id) return;
  const released = gesture;
  const { x, y, slider, text } = released;
  gesture = null;
  const dx = event.clientX - x;
  const dy = event.clientY - y;
  const direction = text ? null : released.direction ?? swipeDirection(dx, dy);
  if (direction) {
    ignoreClick = true;
    lastTap = null;
    if (direction === 'up') {
      if (!answers && released.submit) judge();
      else if (event.pointerType === 'touch') window.scrollBy(0, -dy);
    } else if (!el('next').hidden && dx <= -Math.min(105, round.clientWidth / 3) && performance.now() - released.started <= 600) nextCard();
    else if (!answers && slider) {
      scrub(released, dx);
      previewFor(slider).hidden = true;
    }
  } else if (!text && !answers && Math.abs(dy) > 15 && Math.abs(dy) > Math.abs(dx) && event.pointerType === 'touch') {
    ignoreClick = true;
    lastTap = null;
    window.scrollBy(0, -dy);
  } else if (text && event.pointerType === 'touch' && Math.hypot(dx, dy) < 12) {
    const now = performance.now();
    if (lastTap && !lastTap.handled && now - lastTap.time < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 28) {
      activateText();
      lastTap = { handled: true };
    } else lastTap = { x, y, time: now };
  } else lastTap = null;
});

async function loadPublicDeck() {
  try {
    const [deck, scores] = await Promise.all(['mission-cards.json', 'mission-scores-v3.json'].map(async file => {
      const response = await fetch(new URL(`./${file}`, import.meta.url));
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.text();
    }));
    publicDeck = applyMissionScores(parseDeck(deck), JSON.parse(scores));
    try {
      await connectAccount();
    } catch (error) {
      account = null;
      el('progress-error').textContent = `Spielstand konnte nicht geladen werden. ${error.message}`;
      el('progress-recovery').hidden = false;
      return;
    }
    updateSavedSummary();
    if (!cards) start(playableDeck(), publicSource);
    syncPendingVotes();
  } catch (error) {
    if (!cards) {
      console.error('Missionsdeck konnte nicht geladen werden:', error);
      el('deck-error').textContent = 'Das Missionsdeck konnte nicht geladen werden. Stattdessen kannst du die Demo spielen oder eine Datei lokal öffnen.';
      el('deck-error').hidden = false;
      start(parseDeck(demo), 'Demo · erfundene Werte');
    }
  } finally {
    el('loading').hidden = true;
  }
}

loadPublicDeck();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./offline.js').then(() => navigator.serviceWorker.ready).then(() => {
    el('offline-status').textContent = 'Das Missionsdeck ist in diesem Browser auch offline verfügbar.';
  }).catch(error => {
    el('offline-status').textContent = 'Offline-Start konnte nicht eingerichtet werden.';
    console.error('Offline-Start:', error);
  });
}
