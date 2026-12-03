import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { facetCounts, filterGames } = await import('../../js/app.js');

test('WP6.6/12: facet-aantallen exact gelijk aan individuele filters', () => {
  const games = [
    { title: 'Alfa', status: 'backlog', section: 'modern', group: ' Serie A ', platforms: ['PS5', 'Switch', 'PS5'], years: [2020, 2021, 2020] },
    { title: 'Alfa II', status: 'done', section: 'retro', group: '', platforms: ['Switch'], years: [2020] },
    { title: 'Beta', status: 'playing', section: 'modern', group: 'Serie A', platforms: [], years: [] },
  ];
  const options = { status: ['', 'backlog', 'done', 'playing', 'dropped'], section: ['', 'modern', 'retro'],
    group: ['', 'Serie A', 'Overig'], platform: ['', 'PS5', 'Switch', 'PC'], year: ['', '2020', '2021', '2022'] };
  const blank = { q: '', status: '', section: '', group: '', platform: '', year: '' };
  for (const filters of [blank, { ...blank, q: 'Alfa', section: 'modern' }, { ...blank, platform: 'Switch', year: '2020', status: 'done' }]) {
    for (const [key, vals] of Object.entries(options)) {
      const counts = facetCounts(games, filters, key);
      for (const value of vals) assert.equal(counts.get(value) || 0, filterGames(games, { ...filters, [key]: value }).length, key + ':' + value);
    }
  }
});
