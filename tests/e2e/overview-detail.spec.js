import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const password = 'synthetisch-testwachtwoord-2026';
const seed = [
  ['modern', 'Testserie', 'Testspel Alfa', ['PS5'], 'backlog'],
  ['modern', 'Testserie', 'Testspel Beta', ['Switch'], 'playing'],
  ['retro', 'Andere serie', 'Testspel Gamma', ['PS5'], 'backlog'],
];
async function setup(page, fixture = seed) {
  await page.route('**/js/seed.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'export const SEED = ' + JSON.stringify(fixture) + ';',
  }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, route => route.abort());
  await page.addInitScript(() => localStorage.setItem('games-backlog:bio-offer-dismissed', '1'));
  await page.goto('/');
  const form = page.locator('#form-setup-new');
  await expect(form).toBeVisible();
  await form.locator('input[name="password"][type="password"]').fill(password);
  await form.locator('input[name="confirm"][type="password"]').fill(password);
  await form.getByRole('button', { name: 'Kluis aanmaken', exact: true }).click();
  await expect(page.locator('#screen-app')).toBeVisible();
}

test('WP6.6: gecombineerde filters, lege uitkomst, reset en lokale weergave', async ({ page }) => {
  await setup(page);
  const search = page.getByRole('searchbox', { name: 'Zoeken', exact: true });
  const reset = page.getByRole('button', { name: 'Filters wissen', exact: true });
  const alfa = page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true });
  const beta = page.getByRole('button', { name: 'Testspel Beta: Bezig. Tik voor Uitgespeeld', exact: true });
  const gamma = page.getByRole('button', { name: 'Testspel Gamma: Backlog. Tik voor Bezig', exact: true });
  await expect(reset).toBeDisabled();
  await expect(alfa).toBeVisible();
  await expect(beta).toBeVisible();
  await expect(gamma).toBeVisible();
  await page.getByRole('button', { name: 'Platform: Alle platforms, 3', exact: true }).click();
  await page.getByRole('listbox', { name: 'Platform', exact: true }).getByRole('option', { name: 'PS5 2', exact: true }).click();
  await expect(alfa).toBeVisible();
  await expect(beta).toHaveCount(0);
  await expect(gamma).toBeVisible();
  await search.fill('Alfa');
  await expect(alfa).toBeVisible();
  await expect(gamma).toHaveCount(0);
  await search.fill('onbekend');
  await expect(alfa).toHaveCount(0);
  await expect(page.locator('.empty-title')).toHaveText('Geen games gevonden');
  await page.getByRole('button', { name: 'Weergave: Per serie', exact: true }).click();
  await page.getByRole('listbox', { name: 'Weergave', exact: true }).getByRole('option', { name: 'Eén lijst', exact: true }).click();
  await reset.click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(reset).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Weergave: Eén lijst', exact: true })).toBeVisible();
  await expect(alfa).toBeVisible();
  await expect(beta).toBeVisible();
  await expect(gamma).toBeVisible();
});

test('WP6.7–8: status via lijst en detail, ontbrekende metadata en versleutelde heropening', async ({ page }) => {
  await setup(page);
  const backlog = page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true });
  const playing = page.getByRole('button', { name: 'Testspel Alfa: Bezig. Tik voor Uitgespeeld', exact: true });
  await backlog.focus();
  await page.keyboard.press('Enter');
  await expect(playing).toBeFocused();
  const opener = page.locator('button.gb-body').filter({ has: page.locator('.gb-title', { hasText: /^Testspel Alfa$/ }) });
  await opener.click();
  const detail = page.getByRole('dialog', { name: 'Testspel Alfa', exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.locator('.gb-d-message')).toContainText('De informatie kon niet worden opgehaald');
  await expect(detail.locator('.gb-d-score-none')).toHaveText('–');
  const current = detail.getByRole('button', { name: 'Status: Bezig. Tik voor Uitgespeeld', exact: true });
  await current.focus();
  await page.keyboard.press('Enter');
  const done = detail.getByRole('button', { name: 'Status: Uitgespeeld. Tik voor Backlog', exact: true });
  await expect(done).toBeFocused();
  const dateNote = detail.locator('.gb-d-tile').filter({ has: page.getByRole('button', { name: 'Status: Uitgespeeld. Tik voor Backlog', exact: true }) }).getByText(/^Uitgespeeld \d/);
  await expect(dateNote).toBeVisible();
  const savedDate = await dateNote.textContent();
  await detail.getByRole('button', { name: 'Terug', exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(opener).toBeFocused();
  await page.getByRole('button', { name: 'Vergrendelen', exact: true }).click();
  await expect(page.locator('#screen-lock')).toBeVisible();
  await page.reload();
  const unlock = page.locator('#form-unlock');
  await expect(unlock).toBeVisible();
  await unlock.locator('input[name="password"][type="password"]').fill(password);
  await unlock.getByRole('button', { name: 'Ontgrendelen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Uitgespeeld. Tik voor Backlog', exact: true })).toBeVisible();
  await opener.click();
  await expect(dateNote).toHaveText(savedDate);
});

test('WP6.9: analyse toont ontbrekende datums en scores zonder fictieve waarden', async ({ page }) => {
  await setup(page, [
    ['modern', 'Testserie', 'Testspel Datumloos', ['PS5'], 'done'],
    ['modern', 'Testserie', 'Testspel Zonder score', ['Switch'], 'backlog'],
  ]);
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  const year = page.getByRole('region', { name: 'Uitgespeeld per jaar', exact: true });
  await expect(year.getByText('1 game uitgespeeld zonder datum.', { exact: true })).toBeVisible();
  await expect(year.locator('.gb-an-year')).toHaveCount(0);
  const scores = page.getByRole('region', { name: 'Scores', exact: true });
  await expect(scores.getByText('gemiddelde score (0 van 2 games)', { exact: true })).toBeVisible();
  await expect(scores.locator('.gb-an-tile').filter({ hasText: 'gemiddelde score (0 van 2 games)' }).locator('strong')).toHaveText('–');
});

test('WP6.5/11: rustige en volledige weergaven, aantallen en apparaatvoorkeuren', async ({ page }) => {
  await setup(page);
  const summary = page.getByRole('status').filter({ hasText: /^3 van 3 games$/ });
  await expect(summary).toBeVisible();
  const collapse = page.getByRole('button', { name: 'Alles inklappen', exact: true });
  await collapse.click();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true })).toBeHidden();
  const chooseView = async (from, to) => {
    await page.getByRole('button', { name: 'Weergave: ' + from, exact: true }).click();
    await page.getByRole('listbox', { name: 'Weergave', exact: true }).getByRole('option', { name: to, exact: true }).click();
  };
  await chooseView('Per serie', 'Boxart-muur');
  const wall = page.getByRole('list', { name: 'Boxart-muur', exact: true });
  await expect(wall.getByRole('button', { name: 'Testspel Alfa, Backlog, PS5', exact: true })).toBeVisible();
  await expect(wall.getByRole('button')).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'Zoeken', exact: true }).fill('Alfa');
  await expect(page.getByRole('status').filter({ hasText: /^1 van 3 games$/ })).toBeVisible();
  await expect(wall.getByRole('button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Filters wissen', exact: true }).click();
  await chooseView('Boxart-muur', 'Per serie');
  await expect(page.getByRole('button', { name: 'Alles uitklappen', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Vergrendelen', exact: true }).click();
  await expect(page.locator('#screen-lock')).toBeVisible();
  await page.reload();
  const unlock = page.locator('#form-unlock');
  await unlock.locator('input[name="password"][type="password"]').fill(password);
  await unlock.getByRole('button', { name: 'Ontgrendelen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Weergave: Per serie', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Alles uitklappen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true })).toBeVisible();
  await chooseView('Per serie', 'Per platform');
  await expect(page.getByRole('button', { name: 'PS5 0/2', exact: true })).toBeVisible();
  await chooseView('Per platform', 'Per releasejaar');
  await expect(page.getByRole('button', { name: 'Geen jaar 0/3', exact: true })).toBeVisible();
});

test('W20: kernbediening bij 320 CSS-px, licht/donker en vergrote tekst', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await setup(page);
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    const data = await page.evaluate(() => {
      const status = document.querySelector('.gb-status');
      const surface = status.closest('.card');
      const title = document.querySelector('.gb-title');
      const count = document.querySelector('.gb-result-count');
      const rgb = color => {
        const m = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) throw Error('Unsupported computed color: ' + color);
        return m.slice(1).map(Number);
      };
      const lum = c => rgb(c).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
        .reduce((a, n, i) => a + n * [.2126,.7152,.0722][i], 0);
      const ratio = (a,b) => { const x = [lum(a),lum(b)].sort((a,b)=>a-b); return (x[1]+.05)/(x[0]+.05); };
      return { title: ratio(getComputedStyle(title).color, getComputedStyle(surface).backgroundColor),
        count: ratio(getComputedStyle(count).color, getComputedStyle(document.body).backgroundColor),
        statusBorder: ratio(getComputedStyle(status, '::before').borderTopColor, getComputedStyle(surface).backgroundColor) };
    });
    console.log('W20 CONTRAST ' + scheme + ' ' + JSON.stringify(data));
    expect(data.title).toBeGreaterThanOrEqual(4.5);
    expect(data.count).toBeGreaterThanOrEqual(4.5);
    expect(data.statusBorder).toBeGreaterThanOrEqual(3);
    const status = page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true });
    const box = await status.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The setup used a mouse/touch click; :focus-visible follows keyboard
    // modality. Move with Tab before restoring focus to the target.
    await page.getByRole('searchbox', { name: 'Zoeken', exact: true }).focus();
    await page.keyboard.press('Tab');
    await status.focus();
    await expect(status).toBeFocused();
    expect(await status.evaluate(el => el.matches(':focus-visible'))).toBe(true);
    expect(await status.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
    // 200% root text size is a text enlargement proxy, not native browser zoom.
    await page.evaluate(() => document.documentElement.style.fontSize = '200%');
    const fab = page.getByRole('button', { name: 'Game toevoegen', exact: true });
    await expect(fab).toBeVisible();
    await fab.click();
    const editor = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
    await expect(editor.getByLabel('Titel', { exact: true })).toBeVisible();
    await editor.getByRole('button', { name: 'Sluiten', exact: true }).click();
    await expect(editor).toBeHidden();
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});
