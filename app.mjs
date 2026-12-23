import { compare, dimensions, parseDeck, splitText, swipeVote } from './game.mjs?v=4';

const el = id => document.getElementById(id);
const arrows = ['←', '↑', '→'];
const outcomes = {
  missing: 'Keine gültige gespeicherte Einschätzung verfügbar.',
  tie: 'Decision Lines hat keinen eindeutigen Spitzenwert. Der Vergleich zählt nicht zur Trefferquote.',
  match: 'Dein Urteil stimmt mit der stärksten Einschätzung überein.',
  different: 'Dein Urteil weicht von der stärksten Einschätzung ab.'
};
const keys = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2 };
const voteButtons = [...document.querySelectorAll('[data-vote]')];
const percent = new Intl.NumberFormat('de', { style: 'percent', maximumFractionDigits: 1 });
const api = document.querySelector('meta[name="results-api"]').content;
const publicSource = 'Öffentliches Missionsdeck';
const demo = JSON.stringify({ version: 1, cards: [
  { id: '1', chapter: 'Zusammenarbeit', text: 'Wir teilen, was wir gelernt haben, auch wenn der erste Versuch nicht geklappt hat.', model: { fit: { nicht: .04, teil: .13, voll: .83 }, relevance: { keine: .07, gering: .17, hoch: .76 } } },
  { id: '2', chapter: 'Verantwortung', text: 'Wir hören Rückmeldungen an, aber nur wenn sie unseren Plan bestätigen.', model: { fit: { nicht: .81, teil: .14, voll: .05 }, relevance: { keine: .11, gering: .19, hoch: .70 } } },
  { id: '3', chapter: 'Perspektiven', text: 'Wir nehmen uns Zeit für neue Ideen, solange der bisherige Ablauf unverändert bleibt.', model: { fit: { nicht: .22, teil: .61, voll: .17 }, relevance: { keine: .13, gering: .58, hoch: .29 } } }
] });

let cards, source, index, answers, totals;
let glyphs, shown, remaining, last, frame, gesture;
let importId = 0;
let publicDeck, account, saving = false;
let session = '';

async function requestVotes(path = '/votes', vote) {
  const response = await fetch(`${api}${path}`, {
    method: vote ? 'PUT' : 'GET',
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${session}`, ...(vote ? { 'Content-Type': 'application/json' } : {}) },
    body: vote ? JSON.stringify(vote) : undefined
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'Bitte erneut mit GitHub anmelden.' : 'Speicherdienst derzeit nicht erreichbar.');
  return response.json();
}

async function connectAccount() {
  if (!api) return;
  el('account').hidden = false;
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has('session') || location.hash === '#login-error') {
    history.replaceState(null, '', location.pathname + location.search);
    if (fragment.get('nonce') && fragment.get('nonce') === sessionStorage.getItem('dialog-nonce')) {
      sessionStorage.setItem('dialog-session', fragment.get('session'));
    } else el('account-status').textContent = 'GitHub-Anmeldung fehlgeschlagen.';
    sessionStorage.removeItem('dialog-nonce');
  }
  session = sessionStorage.getItem('dialog-session') || '';
  if (!session) return;
  try {
    account = await requestVotes();
    el('account-status').textContent = `Angemeldet als @${account.login}. Urteile zum Missionsdeck werden privat gespeichert.`;
    el('login').hidden = true;
    el('logout').hidden = false;
  } catch (error) {
    el('account-status').textContent = error.message;
  }
}

el('login').onclick = () => {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('dialog-nonce', nonce);
  sessionStorage.removeItem('dialog-session');
  location.assign(`${api}/login?nonce=${nonce}`);
};
el('logout').onclick = () => {
  sessionStorage.removeItem('dialog-session');
  location.reload();
};

function updateSavedSummary() {
  if (!account || !publicDeck) return;
  const rated = publicDeck.filter(card => Object.hasOwn(account.votes, card.id));
  const stats = dimensions.map(({ key, label, options }) => {
    const kinds = rated.map(card => compare(account.votes[card.id][key], card[key], options).kind);
    return `${label}: ${kinds.filter(kind => kind === 'match').length}/${kinds.filter(kind => kind === 'match' || kind === 'different').length} übereinstimmend`;
  });
  el('saved-summary').textContent = `${rated.length}/${publicDeck.length} Karten gespeichert. ${stats.join(' · ')}`;
}

function playableDeck() {
  return publicDeck.filter(card => !account || !Object.hasOwn(account.votes, card.id));
}

function start(deck, deckSource) {
  cards = deck;
  source = deckSource;
  index = 0;
  totals = dimensions.map(() => ({ matches: 0, comparable: 0 }));
  el('deck').textContent = source;
  el('round').hidden = false;
  el('finished').hidden = true;
  if (cards.length) showCard(false);
  else finishDeck();
}

function showCard(focus = true) {
  cancelAnimationFrame(frame);
  frame = null;
  answers = [];
  gesture = null;
  const card = cards[index];
  el('progress').textContent = `Karte ${index + 1} / ${cards.length}`;
  el('chapter').textContent = card.chapter || 'Unsere Mission';
  el('accessible-text').textContent = card.text;
  el('result').hidden = true;
  el('next').disabled = false;
  el('retry').hidden = true;
  el('save-status').textContent = '';
  for (const id of ['judgment', 'reading-tools', 'hint']) el(id).hidden = false;
  showQuestion();
  el('text').textContent = '';
  el('reading').scrollTop = 0;
  glyphs = splitText(card.text);
  shown = remaining = 0;
  el('play').disabled = el('reveal').disabled = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) reveal();
  else resume();
  if (focus) el('chapter').focus();
}

function showQuestion() {
  const { question, options } = dimensions[answers.length];
  el('question').textContent = `${answers.length + 1}/${dimensions.length} · ${question}`;
  voteButtons.forEach((button, i) => { button.textContent = `${arrows[i]} ${options[i][1]}`; });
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

function pause() {
  cancelAnimationFrame(frame);
  frame = null;
  el('play').textContent = 'Weiterlesen';
}

function resume() {
  last = performance.now();
  el('play').textContent = 'Pause';
  frame = requestAnimationFrame(step);
}

function finishReading() {
  pause();
  el('play').textContent = 'Text vollständig';
  el('play').disabled = el('reveal').disabled = true;
}

function reveal() {
  paint(glyphs.length);
  finishReading();
}

function judge(vote) {
  if (answers.length === dimensions.length || el('round').hidden) return;
  answers.push(vote);
  reveal();
  if (answers.length < dimensions.length) {
    showQuestion();
    el('question').focus();
    return;
  }
  if (account && source === publicSource) {
    el('result').hidden = false;
    el('comparisons').replaceChildren();
    el('result-title').textContent = 'Urteil speichern';
    el('next').disabled = true;
    for (const id of ['judgment', 'reading-tools', 'hint']) el(id).hidden = true;
    saveVote();
  } else showComparison();
}

function showComparison() {
  el('result-title').textContent = 'Dein Urteil im Vergleich';
  el('comparisons').replaceChildren(...dimensions.map((dimension, i) => comparison(dimension, i)));
  el('next').textContent = index + 1 === cards.length ? 'Zum Ergebnis →' : 'Nächste Karte →';
  el('result').hidden = false;
  el('result-title').focus();
  for (const id of ['judgment', 'reading-tools', 'hint']) el(id).hidden = true;
}

async function saveVote() {
  if (saving) return;
  saving = true;
  const { id } = cards[index];
  el('file').disabled = el('logout').disabled = true;
  el('retry').hidden = true;
  el('save-status').textContent = 'Urteil wird gespeichert …';
  try {
    const vote = Object.fromEntries(dimensions.map(({ key, options }, i) => [key, options[answers[i]][0]]));
    const saved = await requestVotes(`/votes/${id}`, vote);
    answers = dimensions.map(({ key, options }) => options.findIndex(([value]) => value === saved[key]));
    account.votes[id] = saved;
    updateSavedSummary();
    el('save-status').textContent = 'Auf GitHub gespeichert.';
    el('next').disabled = false;
    showComparison();
  } catch (error) {
    el('save-status').textContent = `Nicht gespeichert. ${error.message}`;
    el('retry').hidden = false;
    el('retry').focus();
  } finally {
    saving = false;
    el('file').disabled = el('logout').disabled = false;
  }
}
el('retry').onclick = saveVote;

function comparison({ key, label, options }, i) {
  const scores = cards[index][key];
  const [vote, voteLabel] = options[answers[i]];
  const { kind, leaders } = compare(vote, scores, options);
  totals[i].comparable += Number(kind === 'match' || kind === 'different');
  totals[i].matches += Number(kind === 'match');

  const section = document.createElement('section');
  const title = document.createElement('h3');
  title.textContent = `${label}: ${voteLabel}`;
  const detail = document.createElement('p');
  const modelLabel = source.startsWith('Demo') ? 'Demo-Spitzenwert' : 'Decision Lines';
  const leaderText = leaders.length ? `${modelLabel}: ${leaders.map(([, name]) => name).join(' / ')}. ` : '';
  detail.textContent = leaderText + outcomes[kind];
  section.append(title, detail);
  if (scores) {
    const list = document.createElement('ul');
    for (const [option, name] of options) {
      const item = document.createElement('li');
      item.textContent = `${name}: ${percent.format(scores[option])}`;
      list.append(item);
    }
    section.append(list);
  }
  return section;
}

el('next').addEventListener('click', () => {
  index++;
  if (index < cards.length) {
    showCard();
    return;
  }
  finishDeck();
});

function finishDeck() {
  const stats = dimensions.map(({ label }, i) => {
    const { matches, comparable } = totals[i];
    return comparable
      ? `${label}: ${matches} von ${comparable} übereinstimmend (${percent.format(matches / comparable)}).`
      : `${label}: keine vergleichbaren Urteile.`;
  });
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
el('play').addEventListener('click', () => frame === null ? resume() : pause());
el('reveal').addEventListener('click', reveal);
for (const button of voteButtons) {
  button.addEventListener('click', () => judge(Number(button.dataset.vote)));
}

document.addEventListener('keydown', event => {
  const vote = Object.hasOwn(keys, event.key) ? keys[event.key] : null;
  if (vote === null || el('round').hidden || answers.length === dimensions.length || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('input, textarea, select, [contenteditable], #reading')) return;
  event.preventDefault();
  if (!event.repeat) judge(vote);
});

const zone = document.querySelector('.swipe-zone');
zone.addEventListener('pointerdown', event => {
  if (answers.length === dimensions.length || !event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  zone.setPointerCapture(event.pointerId);
});
zone.addEventListener('lostpointercapture', () => { gesture = null; });
zone.addEventListener('pointerup', event => {
  if (event.pointerId !== gesture?.id) return;
  const vote = swipeVote(event.clientX - gesture.x, event.clientY - gesture.y);
  gesture = null;
  if (vote !== null) judge(vote);
});

async function loadPublicDeck() {
  try {
    const response = await fetch(new URL('./mission-cards.json', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    publicDeck = parseDeck(await response.text());
    await connectAccount();
    updateSavedSummary();
    if (!cards) start(playableDeck(), publicSource);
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
