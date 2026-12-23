import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, parseDeck, splitText, swipeVote } from './game.mjs';

test('imports scores and preserves cards with missing or invalid values without inventing a verdict', () => {
  const fit = { nicht: .1, teil: .2, voll: .7 };
  const card = { id: 'one', text: '<example>', model: { fit } };
  assert.deepEqual(parseDeck(JSON.stringify({ version: 1, cards: [card] })), [{ text: '<example>', chapter: '', fit }]);
  const invalid = { ...card, model: { fit: { nicht: .1, teil: .2, voll: .5 } } };
  assert.equal(parseDeck(JSON.stringify({ version: 1, cards: [invalid] }))[0].fit, null);
  assert.throws(() => parseDeck(JSON.stringify({ version: 1, cards: [card, card] })), /Karte 2/);
});

test('only clear human and model verdicts count toward agreement', () => {
  const yes = { nicht: .1, teil: .2, voll: .7 };
  assert.equal(compare('accept', yes).kind, 'match');
  assert.equal(compare('reject', yes).kind, 'different');
  assert.equal(compare('unsure', yes).kind, 'unsure');
  assert.equal(compare('accept', { nicht: .1, teil: .7, voll: .2 }).kind, 'partial');
  assert.equal(compare('reject', { nicht: .45, teil: .1, voll: .45 }).kind, 'tie');
  assert.equal(compare('reject', null).kind, 'missing');
});

test('swipe requires deliberate movement in an allowed direction', () => {
  assert.equal(swipeVote(-55, 0), 'reject');
  assert.equal(swipeVote(80, -20), 'accept');
  assert.equal(swipeVote(0, -55), 'unsure');
  for (const [x, y] of [[54, 0], [0, 60], [60, -60]]) assert.equal(swipeVote(x, y), null);
});

test('letter reveal does not split accents or emoji', () => {
  assert.deepEqual(splitText('a\u0308👩‍💻!'), ['a\u0308', '👩‍💻', '!']);
});
