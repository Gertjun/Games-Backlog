import test from 'node:test';
import assert from 'node:assert/strict';
import { finishedYear, completionStats, scoreStats } from '../../js/analysis.js';

test('WP6.9: kalenderdatum exact, schrikkeldag geldig, geen afgeleid jaar', () => {
  assert.equal(finishedYear('2024-02-29'), 2024);
  for (const v of ['', null, '2023-02-29', '2024-13-01', '2024-04-31', '2024', '2024-01-01extra', '0000-01-01', 2024]) assert.equal(finishedYear(v), null);
  const data = [
    { status: 'done', finished: '2024-02-29' },
    { status: 'done', finished: '2024-12-01' },
    { status: 'done', finished: '2025-01-01' },
    { status: 'done', finished: '', years: [2020], updatedAt: 1760000000000 },
    { status: 'done', finished: '2024-02-30' },
    { status: 'playing', finished: '2023-01-01' },
    { status: 'done', finished: '2023-01-01', deleted: true },
  ];
  const before = structuredClone(data);
  assert.deepEqual(completionStats(data), { byYear: new Map([[2024, 2], [2025, 1]]), noDate: 1, invalidDate: 1, total: 5 });
  assert.deepEqual(data, before);
});

test('WP6.9: ontbrekende/ongeldige scores geen nul of fictieve vergelijking', () => {
  const data = [
    { status: 'done', score: 80, rating: 90 },
    { status: 'done', score: null, rating: 70 },
    { status: 'backlog', score: 100, rating: 0 },
    { status: 'done', score: 101, rating: -1 },
    { status: 'backlog', score: NaN, rating: 200 },
    { status: 'done', score: 20, rating: 10, deleted: true },
  ];
  const s = scoreStats(data, g => g.score);
  assert.deepEqual([s.total, s.doneTotal, s.scored.length, s.doneScores.length, s.rated.length, s.diffs.length], [5,3,2,1,2,1]);
  assert.deepEqual([s.average, s.doneAverage, s.ownAverage, s.diff], [90,80,80,10]);
  const empty = scoreStats([{ status: 'done', score: 0, rating: 0 }], g => g.score);
  assert.deepEqual([empty.average, empty.doneAverage, empty.ownAverage, empty.diff], [null,null,null,null]);
});
