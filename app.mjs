import { compare, fitOptions, parseDeck, splitText, swipeVote } from './game.mjs';

const el = id => document.getElementById(id);
const votes = { reject: 'Ablehnen', unsure: 'Unsicher', accept: 'Zustimmen' };
const outcomes = {
  missing: 'Keine gültige gespeicherte Einschätzung verfügbar.',
  unsure: '„Unsicher“ zählt weder als Treffer noch als Abweichung.',
  tie: 'Decision Lines hat keinen eindeutigen Spitzenwert. Der Vergleich zählt nicht zur Trefferquote.',
  partial: '„Passt teilweise“ ist kein menschliches Unsicherheitsurteil. Der Vergleich zählt nicht zur Trefferquote.',
  match: 'Dein Urteil stimmt mit der stärksten Einschätzung überein.',
  different: 'Dein Urteil weicht von der stärksten Einschätzung ab.'
};
const keys = { ArrowLeft: 'reject', ArrowUp: 'unsure', ArrowRight: 'accept' };
const percent = new Intl.NumberFormat('de', { style: 'percent', maximumFractionDigits: 1 });
const demo = JSON.stringify({ version: 1, cards: [
  { id: '1', chapter: 'Zusammenarbeit', text: 'Wir teilen, was wir gelernt haben, auch wenn der erste Versuch nicht geklappt hat.', model: { fit: { nicht: .04, teil: .13, voll: .83 } } },
  { id: '2', chapter: 'Verantwortung', text: 'Wir hören Rückmeldungen an, aber nur wenn sie unseren Plan bestätigen.', model: { fit: { nicht: .81, teil: .14, voll: .05 } } },
  { id: '3', chapter: 'Perspektiven', text: 'Wir nehmen uns Zeit für neue Ideen, solange der bisherige Ablauf unverändert bleibt.', model: { fit: { nicht: .22, teil: .61, voll: .17 } } }
] });

let cards, source, index, judged, matches, comparable;
let glyphs, shown, remaining, last, frame, gesture;
let importId = 0;

function start(deck, isDemo) {
  cards = deck;
  source = isDemo ? 'Demo · erfundene Werte' : 'Lokale Karten';
  index = matches = comparable = 0;
  el('deck').textContent = source;
  el('round').hidden = false;
  el('finished').hidden = true;
  showCard(false);
}

function showCard(focus = true) {
  cancelAnimationFrame(frame);
  frame = null;
  judged = false;
  gesture = null;
  const card = cards[index];
  el('progress').textContent = `Karte ${index + 1} / ${cards.length} · ${matches}/${comparable} Treffer`;
  el('chapter').textContent = card.chapter || 'Unsere Mission';
  el('accessible-text').textContent = card.text;
  el('result').hidden = true;
  for (const id of ['moves', 'reading-tools', 'hint']) el(id).hidden = false;
  el('text').textContent = '';
  el('reading').scrollTop = 0;
  glyphs = splitText(card.text);
  shown = remaining = 0;
  el('play').disabled = el('reveal').disabled = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) reveal();
  else resume();
  if (focus) el('chapter').focus();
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
  if (judged || el('round').hidden) return;
  judged = true;
  reveal();
  const { fit } = cards[index];
  const { kind, leaders } = compare(vote, fit);
  comparable += Number(kind === 'match' || kind === 'different');
  matches += Number(kind === 'match');
  el('progress').textContent = `Karte ${index + 1} / ${cards.length} · ${matches}/${comparable} Treffer`;
  el('result-title').textContent = `Dein Urteil: ${votes[vote]}`;
  const leaderText = leaders.length ? `${source.startsWith('Demo') ? 'Demo-Einschätzung' : 'Decision Lines'}: ${leaders.map(([, label]) => label).join(' / ')}. ` : '';
  el('comparison').textContent = leaderText + outcomes[kind];
  el('distribution').replaceChildren(...(fit ? fitOptions.map(([key, label]) => {
    const item = document.createElement('li');
    item.textContent = `${label}: ${percent.format(fit[key])}`;
    return item;
  }) : []));
  el('next').textContent = index + 1 === cards.length ? 'Zum Ergebnis →' : 'Nächste Karte →';
  el('result').hidden = false;
  el('result-title').focus();
  for (const id of ['moves', 'reading-tools', 'hint']) el(id).hidden = true;
}

el('next').addEventListener('click', () => {
  index++;
  if (index < cards.length) {
    showCard();
    return;
  }
  el('summary').textContent = comparable
    ? `${cards.length} Karten gespielt. ${matches} von ${comparable} vergleichbaren Urteilen stimmen überein (${percent.format(matches / comparable)}).`
    : `${cards.length} Karten gespielt. Keine vergleichbaren Urteile für eine Trefferquote.`;
  el('round').hidden = true;
  el('finished').hidden = false;
  el('finished-title').focus();
});

el('restart').addEventListener('click', () => {
  start(cards, source.startsWith('Demo'));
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
    start(deck, false);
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
for (const button of document.querySelectorAll('[data-vote]')) {
  button.addEventListener('click', () => judge(button.dataset.vote));
}

document.addEventListener('keydown', event => {
  const vote = Object.hasOwn(keys, event.key) ? keys[event.key] : null;
  if (!vote || judged || el('round').hidden || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('input, textarea, select, [contenteditable], #reading')) return;
  event.preventDefault();
  judge(vote);
});

const zone = document.querySelector('.swipe-zone');
zone.addEventListener('pointerdown', event => {
  if (judged || !event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  zone.setPointerCapture(event.pointerId);
});
zone.addEventListener('lostpointercapture', () => { gesture = null; });
zone.addEventListener('pointerup', event => {
  if (event.pointerId !== gesture?.id) return;
  const vote = swipeVote(event.clientX - gesture.x, event.clientY - gesture.y);
  gesture = null;
  if (vote) judge(vote);
});

start(parseDeck(demo), true);
