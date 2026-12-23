import assert from 'node:assert/strict';
import test from 'node:test';
import { decisionPosition, dimensions, parseDeck, splitText, swipeDirection, votePosition } from './game.mjs';

test('imports scores and preserves cards with missing or invalid values without inventing a verdict', () => {
  const fit = { nicht: .1, teil: .2, voll: .7 };
  const relevance = { keine: .1, gering: .7, hoch: .2 };
  const card = { id: 'one', text: '<example>', model: { fit, relevance } };
  assert.deepEqual(parseDeck(JSON.stringify({ version: 1, cards: [card] })), [{ id: 'one', text: '<example>', chapter: '', fit, relevance }]);
  const invalid = { ...card, model: { fit: { nicht: .1, teil: .2, voll: .5 }, relevance } };
  assert.deepEqual(parseDeck(JSON.stringify({ version: 1, cards: [invalid] })), [{ id: 'one', text: '<example>', chapter: '', fit: null, relevance }]);
  assert.throws(() => parseDeck(JSON.stringify({ version: 1, cards: [card, card] })), /Karte 2/);
});

test('uses all three probabilities and keeps legacy choices on the same scale', () => {
  const [fit, relevance] = dimensions.map(({ options }) => options);
  assert.equal(decisionPosition({ nicht: .2, teil: .3, voll: .5 }, fit), 65);
  assert.equal(decisionPosition({ keine: .5, gering: 0, hoch: .5 }, relevance), 50);
  assert.equal(decisionPosition(null, relevance), null);
  assert.equal(votePosition('gering', relevance), 50);
  assert.equal(votePosition(73, relevance), 73);
  assert.equal(votePosition(101, relevance), null);
});

test('swipe requires deliberate movement in an allowed direction', () => {
  assert.equal(swipeDirection(0, -55), 'up');
  assert.equal(swipeDirection(-80, 0), 'side');
  assert.equal(swipeDirection(35, 0), 'side');
  for (const [x, y] of [[0, -54], [34, 0], [0, 60], [60, -60]]) assert.equal(swipeDirection(x, y), null);
});

test('letter reveal does not split accents or emoji', () => {
  assert.deepEqual(splitText('a\u0308👩‍💻!'), ['a\u0308', '👩‍💻', '!']);
});
