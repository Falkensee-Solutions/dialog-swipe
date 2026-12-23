export const dimensions = [
  { key: 'fit', label: 'Passung', question: 'Wie gut passt der Text zu unserer Mission?', options: [
    ['nicht', 'Passt nicht'], ['teil', 'Passt teilweise'], ['voll', 'Passt voll']
  ] },
  { key: 'relevance', label: 'Relevanz', question: 'Wie relevant ist der Text für unsere Mission?', options: [
    ['keine', 'Nicht relevant'], ['gering', 'Weniger relevant'], ['hoch', 'Sehr relevant']
  ] }
];

const segmenter = new Intl.Segmenter('de', { granularity: 'grapheme' });

export function splitText(text) {
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
}

export function parseDeck(json) {
  const deck = JSON.parse(json);
  if (deck?.version !== 1 || !Array.isArray(deck.cards) || !deck.cards.length) {
    throw new Error('Erwartet wird ein JSON-Objekt mit version: 1 und einem nicht leeren cards-Array.');
  }
  const ids = new Set();
  return deck.cards.map((card, index) => {
    if (typeof card?.id !== 'string' || !card.id.trim() || ids.has(card.id) ||
        typeof card.text !== 'string' || !card.text.trim()) {
      throw new Error(`Karte ${index + 1} braucht einen Text und eine eindeutige ID.`);
    }
    ids.add(card.id);
    return {
      id: card.id,
      text: card.text,
      chapter: typeof card.chapter === 'string' ? card.chapter : '',
      ...Object.fromEntries(dimensions.map(({ key, options }) => [key, readScores(card.model?.[key], options)]))
    };
  });
}

function readScores(scores, options) {
  const values = options.map(([key]) => scores?.[key]);
  if (!values.every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
      Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > 0.01) {
    return null;
  }
  return Object.fromEntries(options.map(([key], index) => [key, values[index]]));
}

export function compare(vote, scores, options) {
  if (!scores) return { kind: 'missing', leaders: [] };
  const max = Math.max(...Object.values(scores));
  const leaders = options.filter(([key]) => max - scores[key] < 1e-9);
  if (leaders.length !== 1) return { kind: 'tie', leaders };
  return { kind: leaders[0][0] === vote ? 'match' : 'different', leaders };
}

export function swipeVote(dx, dy) {
  if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
    return dx < 0 ? 0 : 2;
  }
  if (dy <= -55 && -dy > Math.abs(dx) * 1.25) return 1;
  return null;
}
