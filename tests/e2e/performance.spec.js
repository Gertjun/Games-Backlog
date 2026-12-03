import { test, expect } from '@playwright/test';

// Same browser, runner and data for original and candidate. No actual user
// seed, vault, remote sync or live metadata. Measures app-level work only.
test.use({ serviceWorkers: 'block' });
test('WP6.12: comparative render, filter and enrichment burden', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.route('**/js/seed.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export const SEED = [];' }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, route => route.abort());
  const paths = { baseline: '/.perf-baseline/', candidate: '/' };
  const results = [];
  for (const size of [100, 1000]) {
    const measurements = { baseline: [], candidate: [] };
    // Alternate order to reduce systematic warm-run effects.
    for (let i = 0; i < 5; i++) {
      for (const variant of (i % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'])) {
        const base = paths[variant];
        const url = base + 'perf-fixture.html';
        await page.route('**' + url, route => route.fulfill({ contentType: 'text/html', body:
          '<!doctype html><html lang="nl"><meta name="viewport" content="width=device-width, initial-scale=1">'
          + '<link rel="stylesheet" href="' + base + 'css/base.css"><link rel="stylesheet" href="' + base + 'css/app.css">'
          + '<main id="app-root" class="app-root"></main></html>' }));
        await page.goto(url, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const row = await page.evaluate(async ({ base, size }) => {
          localStorage.removeItem('games-backlog:view');
          localStorage.removeItem('games-backlog:collapsed');
          const root = document.querySelector('#app-root');
          const games = Array.from({ length: size }, (_, i) => ({
            id: 'perf-' + i, title: 'Synthetic ' + (i % 10 === 0 ? 'Needle ' : 'Game ') + i, group: 'Group ' + (i % 25),
            platforms: [['PS5','Switch','PC'][i % 3]],
            years: [1990 + i % 35], status: ['backlog','playing','done'][i % 3],
            section: i % 2 ? 'modern' : 'retro', rating: 0, playedOn: '', finished: '', notes: '', createdAt: 1, updatedAt: 1,
          }));
          // Complete metadata fixture except 12 missing entries in the enrichment trial.
          const gameInfo = games.map(g => ({ id: g.id, query: g.title, found: false, fetchedAt: Date.now(), pinned: true }));
          const data = { schema: 9, games, gameInfo };
          const ctx = { data, screen: 'overview', go() {}, setBadge() {}, update() { throw Error('unexpected write'); } };
          const t0 = performance.now();
          const { app } = await import(base + 'js/app.js');
          const { startEnrich, progress, onProgress } = await import(base + 'js/enrich.js');
          const importMs = performance.now() - t0;
          const render = () => { const t = performance.now(); app.render(root, ctx); root.getBoundingClientRect(); return performance.now() - t; };
          const firstRenderMs = render();
          const warmRenderMs = render();
          const fullNodes = root.querySelectorAll('*').length;
          const search = root.querySelector('input[type=search]');
          const t = performance.now();
          search.value = 'Needle'; search.dispatchEvent(new Event('input', { bubbles: true }));
          root.getBoundingClientRect();
          const filterMs = performance.now() - t;
          const matched = root.querySelectorAll('.gb-game').length;
          const domNodes = root.querySelectorAll('*').length;
          const collapse = root.querySelector('.gb-collapse-all');
          collapse.click();
          const collapsedRenderMs = render();
          const collapsedNodes = root.querySelectorAll('*').length;
          const tExpand = performance.now();
          root.querySelector('.gb-collapse-all').click();
          root.getBoundingClientRect();
          const expandMs = performance.now() - tExpand;
          const expandedMatched = root.querySelectorAll('.gb-game').length;

          let requests = 0, writes = 0;
          // Real enrich worker/queue; synthetic transport via intercepted fetch,
          // no credentials or network. No-match response is deterministic.
          const originalFetch = window.fetch;
          window.fetch = async () => { requests++; return new Response(JSON.stringify({ query: { pages: [] } }), { headers: { 'Content-Type': 'application/json' } }); };
          const enrichData = { schema: 9, games: games.map(g => ({ ...g, title: 'Enrich fixture ' + g.id })), gameInfo: gameInfo.slice(12).map((r,i) => ({ ...r, query: 'Enrich fixture ' + games[i+12].id })) };
          try {
            // Meet de worker vanaf het starten tot zijn eigen voltooiingsmelding,
            // niet tot de eerstvolgende 10 ms-poll. De meting is bewust
            // worker-only; de functionele UI/progress-regressies blijven apart.
            const start = performance.now();
            await new Promise((resolve, reject) => {
              let started = false;
              const timeout = setTimeout(() => { onProgress(null); reject(new Error('Enrichment completion timeout')); }, 10000);
              onProgress(() => {
                if (progress.active) started = true;
                if (started && !progress.active) { clearTimeout(timeout); onProgress(null); resolve(); }
              });
              startEnrich({ data: enrichData, update: async mutate => { writes++; mutate(enrichData); } }, 9);
            });
            return { importMs, firstRenderMs, warmRenderMs, filterMs, matched, domNodes, fullNodes, collapsedRenderMs, collapsedNodes, expandMs, expandedMatched,
              enrichMs: performance.now() - start, requests, writes, enrichDone: progress.done, active: progress.active };
          } finally { window.fetch = originalFetch; }
        }, { base, size });
        expect(row.matched).toBe(size / 10);
        expect(row.expandedMatched).toBe(size / 10);
        expect(row.requests).toBe(12);
        expect(row.enrichDone).toBe(12);
        expect(row.active).toBe(false);
        expect(row.writes).toBeGreaterThan(0);
        measurements[variant].push(row);
        await page.unroute('**' + url);
      }
    }
    const metrics = ['importMs','firstRenderMs','warmRenderMs','filterMs','enrichMs','requests','writes','domNodes','fullNodes','collapsedRenderMs','collapsedNodes','expandMs'];
    const summary = {};
    for (const variant of ['baseline','candidate']) {
      summary[variant] = Object.fromEntries(metrics.map(key => {
        const sorted = measurements[variant].map(row => row[key]).sort((a,b)=>a-b);
        return [key,{ min: sorted[0], median: sorted[2], max: sorted[4] }];
      }));
    }
    const regression = metrics.filter(k => k.endsWith('Ms') && summary.candidate[k].median > 1.1 * summary.baseline[k].median);
    results.push({ size, measurements, summary, reviewRequired: regression });
  }
  const report = JSON.stringify({ browser: testInfo.project.name, results }, null, 2);
  console.log('WP6.12 PERF ' + JSON.stringify({ browser: testInfo.project.name, results: results.map(({size,summary,reviewRequired})=>({size,summary,reviewRequired})) }));
  await testInfo.attach('performance-comparison.json', { body: report, contentType: 'application/json' });
});
