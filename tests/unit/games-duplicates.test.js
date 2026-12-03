import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { possibleDuplicates, duplicateCandidates, confirmDuplicateBatch } = await import('../../js/duplicates.js');

const game = { id: 'a', title: 'Testspel Één', platforms: ['PS5'] };

test('W13: titel, hoofdletters, witruimte, unicode en platformalias', () => {
  const candidate = { title: '  TESTSPEL  E\u0301e\u0301n ', platforms: ['PlayStation 5'] };
  const existing = { ...game, title: 'Testspel Één' };
  const before = structuredClone(existing);
  assert.deepEqual(possibleDuplicates([existing], candidate), [existing]);
  assert.deepEqual(existing, before);
});

test('W13: overlap bij meerdere platforms, niet bij een ander platform of editie', () => {
  assert.deepEqual(possibleDuplicates([game], { title: game.title, platforms: ['Switch', 'PS5'] }), [game]);
  for (const candidate of [
    { title: game.title, platforms: ['PS4'] },
    { title: game.title + ' (Remastered)', platforms: ['PS5'] },
    { title: game.title, platforms: [] },
    { title: '', platforms: ['PS5'] },
    { ...game },
  ]) assert.deepEqual(possibleDuplicates([game], candidate), []);
});

test('W13: grafstenen en lege platformlabels zijn geen actieve duplicaten', () => {
  assert.deepEqual(possibleDuplicates([{ ...game, deleted: true }], { title: game.title, platforms: ['PS5'] }), []);
  assert.deepEqual(possibleDuplicates([{ ...game, platforms: [' '] }], { title: game.title, platforms: [' '] }), []);
});

test('W13: serie-import vergelijkt geselecteerde platforms en kandidaten onderling', () => {
  const first = { title: game.title, platforms: ['Switch'] };
  const duplicate = { title: game.title, platforms: ['PS5'] };
  const second = { title: game.title, platforms: ['Nintendo Switch'] };
  const edition = { title: game.title + ' (Remastered)', platforms: ['Switch'] };
  const unknown = { title: game.title, platforms: [] };
  const candidates = [first, duplicate, second, edition, unknown];
  const before = structuredClone(candidates);
  assert.deepEqual(duplicateCandidates([game], candidates), [duplicate, second]);
  assert.deepEqual(candidates, before);
  const messages = [];
  const ctx = { data: { games: [game] }, confirm: (msg) => { messages.push(msg); return false; } };
  assert.equal(confirmDuplicateBatch(ctx, candidates), false);
  assert.match(messages[0], /Mogelijk dubbele games/);
  assert.equal(confirmDuplicateBatch(ctx, [first, edition, unknown]), true);
  assert.equal(messages.length, 1);
  ctx.confirm = () => true;
  assert.equal(confirmDuplicateBatch(ctx, candidates), true);
});
