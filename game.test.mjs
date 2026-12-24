import assert from 'node:assert/strict';
import test from 'node:test';
import { applyMissionScores, decisionPosition, dimensions, legacyDimensions, parseDeck, splitText, swipeDirection, votePosition } from './game.mjs';

test('visibility scores join by stable ID and never retain the old model on the personal axis', () => {
  const cards = [{ id: 'a', text: 'A', fit: { nicht: 1 } }, { id: 'b', text: 'B' }];
  const visibility = { gegenbeleg: .1, teilweise: .2, klar: .1, offen: .6 };
  const row = id => ({ id, visibility });
  const data = { deployment: 'Decision-1.1', rubric: 'forum-dialog-v3', reviews: [row('b'), row('a')] };
  assert.deepEqual(applyMissionScores(cards, data), cards.map(card => ({ ...card, fit: null, relevance: visibility })));
  assert.throws(() => applyMissionScores(cards, { ...data, reviews: [row('a'), row('a')] }), /für b/);
});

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
  const [fit, relevance] = legacyDimensions.map(({ options }) => options);
  assert.equal(decisionPosition({ nicht: .2, teil: .3, voll: .5 }, fit), 65);
  assert.equal(decisionPosition({ keine: .5, gering: 0, hoch: .5 }, relevance), 50);
  assert.equal(decisionPosition(null, relevance), null);
  assert.equal(votePosition('gering', relevance), 50);
  assert.equal(votePosition(73, relevance), 73);
  assert.equal(votePosition(101, relevance), null);
});

test('omits the marker for unknown or tied visibility and otherwise normalizes only known values', () => {
  const { options } = dimensions[1];
  assert.equal(decisionPosition({ gegenbeleg: .1, teilweise: .2, klar: .3, offen: .4 }, options), null);
  assert.equal(decisionPosition({ gegenbeleg: .1, teilweise: .1, klar: .4, offen: .4 }, options), null);
  assert.equal(decisionPosition({ gegenbeleg: 0, teilweise: .25, klar: .5, offen: .25 }, options), 250 / 3);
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
