import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, dimensions, parseDeck, splitText, swipeVote } from './game.mjs';

test('imports scores and preserves cards with missing or invalid values without inventing a verdict', () => {
  const fit = { nicht: .1, teil: .2, voll: .7 };
  const relevance = { keine: .1, gering: .7, hoch: .2 };
  const card = { id: 'one', text: '<example>', model: { fit, relevance } };
  assert.deepEqual(parseDeck(JSON.stringify({ version: 1, cards: [card] })), [{ id: 'one', text: '<example>', chapter: '', fit, relevance }]);
  const invalid = { ...card, model: { fit: { nicht: .1, teil: .2, voll: .5 }, relevance } };
  assert.deepEqual(parseDeck(JSON.stringify({ version: 1, cards: [invalid] })), [{ id: 'one', text: '<example>', chapter: '', fit: null, relevance }]);
  assert.throws(() => parseDeck(JSON.stringify({ version: 1, cards: [card, card] })), /Karte 2/);
});

test('middle categories count independently toward fit and relevance agreement', () => {
  const [fit, relevance] = dimensions.map(({ options }) => options);
  assert.equal(compare('teil', { nicht: .1, teil: .7, voll: .2 }, fit).kind, 'match');
  assert.equal(compare('gering', { keine: .1, gering: .7, hoch: .2 }, relevance).kind, 'match');
  assert.equal(compare('hoch', { keine: .1, gering: .7, hoch: .2 }, relevance).kind, 'different');
  assert.equal(compare('nicht', { nicht: .45, teil: .1, voll: .45 }, fit).kind, 'tie');
  assert.equal(compare('keine', null, relevance).kind, 'missing');
});

test('swipe requires deliberate movement in an allowed direction', () => {
  assert.equal(swipeVote(-55, 0), 0);
  assert.equal(swipeVote(80, -20), 2);
  assert.equal(swipeVote(0, -55), 1);
  for (const [x, y] of [[54, 0], [0, 60], [60, -60]]) assert.equal(swipeVote(x, y), null);
});

test('letter reveal does not split accents or emoji', () => {
  assert.deepEqual(splitText('a\u0308👩‍💻!'), ['a\u0308', '👩‍💻', '!']);
});
