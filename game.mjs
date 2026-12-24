export const dimensions = [
  { key: 'fit', label: 'Wie wichtig sollte uns dieses Ideal sein?', personal: true, options: [
    ['nicht', 'Nicht wichtig'], ['teil', 'Teils wichtig'], ['voll', 'Sehr wichtig']
  ] },
  { key: 'relevance', label: 'Wird nach außen sichtbar, dass wir diesem Ideal folgen?', options: [
    ['gegenbeleg', 'Gegenbeleg'], ['teilweise', 'Teilweise sichtbar'], ['klar', 'Klar sichtbar']
  ] }
];

export const legacyDimensions = [
  { key: 'fit', label: 'Passung', options: [
    ['nicht', 'Passt nicht'], ['teil', 'Passt teilweise'], ['voll', 'Passt voll']
  ] },
  { key: 'relevance', label: 'Relevanz', options: [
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
      ...Object.fromEntries(legacyDimensions.map(({ key, options }) => [key, readScores(card.model?.[key], options)]))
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

export function applyMissionScores(cards, data) {
  if (data?.deployment !== 'Decision-1.1' || data.rubric !== 'forum-dialog-v3' ||
      !Array.isArray(data.reviews) || data.reviews.length !== cards.length) {
    throw new Error('Ungültige oder unvollständige Decision-1.1-Neubewertung.');
  }
  const reviews = new Map(data.reviews.map(review => [review.id, review]));
  return cards.map(card => {
    const review = reviews.get(card.id);
    const relevance = readScores(review?.visibility, [...dimensions[1].options, ['offen']]);
    if (!relevance) throw new Error(`Fehlende oder ungültige Neubewertung für ${card.id}.`);
    return { ...card, fit: null, relevance };
  });
}

export function votePosition(vote, options) {
  if (Number.isInteger(vote) && vote >= 0 && vote <= 100) return vote;
  const index = options.findIndex(([key]) => key === vote);
  return index < 0 ? null : index * 50;
}

export function decisionPosition(scores, options) {
  if (!scores) return null;
  const values = options.map(([key]) => scores[key]);
  if (scores.offen >= Math.max(...values)) return null;
  return (50 * values[1] + 100 * values[2]) / values.reduce((sum, value) => sum + value, 0);
}

export function swipeDirection(dx, dy) {
  if (Math.abs(dx) >= 35 && Math.abs(dx) > Math.abs(dy) * 1.25) return 'side';
  if (dy <= -55 && -dy > Math.abs(dx) * 1.25) return 'up';
  return null;
}
