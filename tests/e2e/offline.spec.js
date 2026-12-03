import { test, expect } from '@playwright/test';
import { mkdtemp, cp, writeFile, rm, readFile } from 'node:fs/promises';
import { join, basename, resolve, sep, extname } from 'node:path';
import { createServer } from 'node:http';

async function fixtureServer(dir) {
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const path = resolve(dir, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!path.startsWith(resolve(dir) + sep)) { res.writeHead(403).end(); return; }
      const bytes = await readFile(path);
      res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream',
        'Cache-Control': 'no-store' }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  return { url: 'http://127.0.0.1:' + server.address().port + '/', stop: async () => {
    if (!server.listening) return;
    await new Promise((ok, fail) => { server.close(err => err ? fail(err) : ok()); server.closeAllConnections(); });
  } };
}

test.use({ serviceWorkers: 'allow' });

test('WP6.7: serviceworker herstart offline met bewaarde score en eigen notities', async ({ page, context, browserName }) => {
  test.setTimeout(90000);
  const dir = await mkdtemp(join(process.cwd(), '.offline-fixture-'));
  let fixture, failed = false;
  page.setDefaultTimeout(15000);
  const password = 'synthetisch-testwachtwoord-2026';
  const title = 'Synthetisch offline spel';
  try {
    // De werkelijke seed wordt niet gekopieerd of ingelezen. Alleen statische
    // appbestanden; aparte SW-scope en verse browsercontext.
    for (const name of ['index.html', 'manifest.webmanifest', 'core-manifest.json', 'pwa-core.lock.json', 'sw.js', 'css', 'icons', 'js']) {
      await cp(join(process.cwd(), name), join(dir, name), {
        recursive: true, filter: src => basename(src) !== 'seed.js',
      });
    }
    await writeFile(join(dir, 'js', 'seed.js'), 'export const SEED = [];');
    // Installeer op een lege, aparte pagina in dezelfde scope. De app-shell
    // ziet dan vanaf de eerste eigen navigatie een stabiele controller, niet
    // de statechange-race tijdens de allereerste installatie.
    await writeFile(join(dir, 'test-install.html'), '<!doctype html><title>Synthetische SW-installatie</title>');
    fixture = await fixtureServer(dir);
    let externalRequests = 0;
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === new URL(fixture.url).origin ? route.continue() : route.abort();
    });
    // WebKit en Chromium onderscheppen requests vanuit een gecontroleerde
    // pagina niet identiek. Mock uitsluitend de externe API op fetch-niveau;
    // de lokale bestanden, versleuteling, IndexedDB en SW blijven echt.
    await page.exposeFunction('countSyntheticMetadataRequest', () => { externalRequests++; });
    await page.addInitScript(({ title }) => {
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.origin === location.origin) return nativeFetch(input, init);
        await window.countSyntheticMetadataRequest();
        if (!navigator.onLine || url.hostname !== 'en.wikipedia.org' || url.pathname !== '/w/api.php') throw new TypeError('Synthetic network unavailable');
        const p = url.searchParams;
        let json;
        if (p.get('generator') === 'search') json = { query: { pages: [{ pageid: 12345, title, description: 'video game' }] } };
        else if (p.get('prop') === 'revisions') json = { query: { pages: [{ revisions: [{ slots: { main: { content: '| MC = 83/100' } } }] }] } };
        else if (p.get('prop') === 'extracts') json = { query: { pages: [{ extract: 'Synthetische online samenvatting.' }] } };
        else throw new TypeError('Unexpected synthetic metadata request');
        return new Response(JSON.stringify(json), { headers: { 'Content-Type': 'application/json' } });
      };
    }, { title });
    await page.addInitScript(() => localStorage.setItem('games-backlog:bio-offer-dismissed', '1'));
    // WebKit's native setOffline + reload fails internally in this runner.
    // Emulate only the browser's connectivity indicator there; shut down
    // the actual HTTP origin for BOTH engines before cache restart.
    await page.addInitScript(({ browserName }) => {
      if (browserName === 'webkit' && sessionStorage.getItem('test-offline') === '1') {
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      }
    }, { browserName });
    await page.goto(new URL('test-install.html', fixture.url).href);
    await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); });
    await expect.poll(() => page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return Boolean(reg?.active?.state === 'activated' && navigator.serviceWorker.controller && !reg.installing && !reg.waiting);
    }), { timeout: 30000, message: 'Eerste installatie volledig geactiveerd vóór app-start' }).toBe(true);
    await page.goto(fixture.url);
    // A missing precache asset prevents installation; fail with a bounded assertion.
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return Boolean(registration?.active && navigator.serviceWorker.controller);
    }), { timeout: 20000, message: 'Serviceworker actief en pagina gecontroleerd na volledige precache' }).toBe(true);
    const cachedSeed = await page.evaluate(async () => (await (await caches.match(new URL('js/seed.js', location.href))).text()));
    expect(cachedSeed).toBe('export const SEED = [];');
    await expect(page.locator('#update-banner')).toBeHidden();
    const setup = page.locator('#form-setup-new');
    await setup.locator('input[name="password"][type="password"]').fill(password);
    await setup.locator('input[name="confirm"][type="password"]').fill(password);
    await setup.getByRole('button', { name: 'Kluis aanmaken', exact: true }).click();
    await expect(page.locator('#screen-app')).toBeVisible();
    await page.getByRole('button', { name: 'Game toevoegen', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
    await editor.getByLabel('Titel', { exact: true }).fill(title);
    // De 350 ms-debounce kan tijdens een scroll/klik de formulierhoogte
    // veranderen. Wacht op de echte suggestie vóór de rest van de bediening.
    // Kies hem niet: de achtergrondverrijking blijft het te toetsen pad.
    await expect(editor.getByRole('option', { name: /Synthetisch offline spel/ })).toBeVisible({ timeout: 15000 });
    await editor.getByLabel('Platforms (komma-gescheiden)', { exact: true }).fill('PS5');
    await editor.getByLabel('Notities', { exact: true }).fill('Synthetische offline notitie');
    expect(await editor.locator('form').evaluate(form => ({
      valid: form.checkValidity(), title: form.elements.title.value,
      platforms: form.elements.platforms.value, notes: form.elements.notes.value
    }))).toEqual({ valid: true, title, platforms: 'PS5', notes: 'Synthetische offline notitie' });
    const save = editor.getByRole('button', { name: 'Opslaan', exact: true });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeVisible();
    await save.click();
    await expect(editor).toBeHidden({ timeout: 15000 });
    // Wacht op daadwerkelijk opgeslagen score in Overzicht, niet alleen
    // in het tijdelijke detailscherm.
    await expect(page.locator('.gb-score[aria-label="Metascore 83"]')).toBeVisible({ timeout: 30000 });
    expect(externalRequests).toBeGreaterThan(0);
    await expect(page.locator('#update-banner')).toBeHidden();
    await page.getByRole('button', { name: 'Vergrendelen', exact: true }).click();
    await expect(page.locator('#screen-lock')).toBeVisible();
    const countBefore = externalRequests;
    await page.evaluate(() => sessionStorage.setItem('test-offline', '1'));
    await fixture.stop();
    // Independently verify the origin is gone from the Node test process.
    await expect(fetch(fixture.url)).rejects.toThrow();
    if (browserName !== 'webkit') await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    expect(await page.evaluate(async () => {
      const url = new URL('./uncached-offline-probe-' + Date.now(), location.href);
      if (await caches.match(url)) return false;
      try { await fetch(url, { cache: 'no-store' }); return false; } catch { return true; }
    })).toBe(true);
    const unlock = page.locator('#form-unlock');
    await expect(unlock).toBeVisible();
    await unlock.locator('input[name="password"][type="password"]').fill(password);
    await unlock.getByRole('button', { name: 'Ontgrendelen', exact: true }).click();
    await expect(page.locator('.gb-score[aria-label="Metascore 83"]')).toBeVisible();
    await page.locator('button.gb-body').filter({ has: page.locator('.gb-title', { hasText: /^Synthetisch offline spel$/ }) }).click();
    const detail = page.getByRole('dialog', { name: title, exact: true });
    await expect(detail.getByRole('status').filter({ hasText: 'Offline: bewaarde game-informatie.' })).toBeVisible();
    await expect(detail.locator('.gb-d-score[aria-label="83 van de 100"]')).toBeVisible();
    await expect(detail.getByText('Synthetische offline notitie', { exact: true })).toBeVisible();
    await expect(detail.getByText('Synthetische online samenvatting.', { exact: true })).toHaveCount(0);
    expect(externalRequests).toBe(countBefore);
    await detail.getByRole('button', { name: 'Status: Backlog. Tik voor Bezig', exact: true }).click();
    await expect(detail.getByRole('button', { name: 'Status: Bezig. Tik voor Uitgespeeld', exact: true })).toBeVisible();
    await detail.getByRole('button', { name: 'Terug', exact: true }).click();
    await page.getByRole('button', { name: 'Vergrendelen', exact: true }).click();
    await expect(page.locator('#screen-lock')).toBeVisible();
    await page.reload({ waitUntil: 'load' });
    await unlock.locator('input[name="password"][type="password"]').fill(password);
    await unlock.getByRole('button', { name: 'Ontgrendelen', exact: true }).click();
    await expect(page.getByRole('button', { name: title + ': Bezig. Tik voor Uitgespeeld', exact: true })).toBeVisible();
    expect(externalRequests).toBe(countBefore);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const cleanupErrors = [];
    // WebKit was nooit native offline. Een al gesloten context kan de
    // oorspronkelijke fout niet vervangen; server en tempmap altijd opruimen.
    if (browserName !== 'webkit' && !page.isClosed()) {
      try { await context.setOffline(false); } catch (e) { cleanupErrors.push(e); }
    }
    try { if (!page.isClosed()) await page.close(); } catch (e) { cleanupErrors.push(e); }
    try { await fixture?.stop(); } catch (e) { cleanupErrors.push(e); }
    try { await rm(dir, { recursive: true, force: true }); } catch (e) { cleanupErrors.push(e); }
    if (cleanupErrors.length) {
      if (!failed) throw new AggregateError(cleanupErrors, 'Offline fixture cleanup failed');
      console.warn('Cleanup na oorspronkelijke offlineproeffout:', cleanupErrors.map(e => e.message));
    }
  }
});
