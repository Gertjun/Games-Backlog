import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function createEmptyVault(page, seriesFixture = false) {
  await page.route('**/js/seed.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'export const SEED = ' + JSON.stringify(seriesFixture === 'check' ? [['modern', 'Synthetische serie', 'Synthetische basisgame', ['PS5'], 'backlog']] : []) + ';',
  }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, route => route.abort());
  if (seriesFixture) {
    await page.route('https://www.wikidata.org/w/api.php?**', async route => {
      const p = new URL(route.request().url()).searchParams;
      const snak = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
      const entity = (id, label, platforms) => ({ id, labels: { en: { value: label } },
        descriptions: { en: { value: 'video game' } },
        claims: { P31: [snak('Q7889')], P400: platforms.map(snak) } });
      let result;
      if (p.get('action') === 'wbsearchentities' && p.get('search') === 'Synthetische serie') {
        result = { search: [{ id: 'Q900', label: 'Synthetische serie', description: 'video game series' }] };
      } else if (p.get('srsearch') === 'haswbstatement:P179=Q900') {
        result = { query: { search: [{ title: 'Q901' }, { title: 'Q902' }] } };
      } else if (p.get('ids') === 'Q901|Q902') {
        result = { entities: {
          Q901: entity('Q901', 'Synthetisch testspel W13', ['Q903', 'Q904']),
          Q902: entity('Q902', seriesFixture === 'check' ? 'SYNTHETISCH TESTSPEL W13' : 'Synthetisch testspel W13 (Remastered)', ['Q903'])
        } };
      } else if (p.get('props') === 'labels' && p.get('ids')?.includes('Q903')) {
        result = { entities: { Q903: { labels: { en: { value: 'PlayStation 5' } } }, Q904: { labels: { en: { value: 'Nintendo Switch' } } } } };
      } else return route.abort();
      await route.fulfill({ json: result, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
  }
  await page.addInitScript(() => localStorage.setItem('games-backlog:bio-offer-dismissed', '1'));
  await page.goto('/');
  const setup = page.locator('#form-setup-new');
  // Core voegt de Toon-knop en sterkte-indicator binnen het label toe.
  // Passwordinputs hebben geen impliciete textboxrol: gebruik het unieke formulier-veld.
  await expect(setup).toBeVisible();
  await setup.locator('input[name="password"][type="password"]').fill('synthetisch-testwachtwoord-2026');
  await setup.locator('input[name="confirm"][type="password"]').fill('synthetisch-testwachtwoord-2026');
  await setup.getByRole('button', { name: 'Kluis aanmaken', exact: true }).click();
  await expect(page.locator('#screen-app')).toBeVisible();
}

test('W13: waarschuwing annuleren of bewust aparte kaart toevoegen', async ({ page }) => {
  await createEmptyVault(page);

  const title = 'Synthetisch testspel W13';
  const status = page.getByRole('button', { name: title + ': Backlog. Tik voor Bezig', exact: true, includeHidden: true });
  const open = async (platform) => {
    await page.getByRole('button', { name: 'Game toevoegen', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
    await editor.getByLabel('Titel', { exact: true }).fill(title);
    await editor.getByLabel('Platforms (komma-gescheiden)', { exact: true }).fill(platform);
    return editor;
  };
  let editor = await open('PS5');
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(status).toHaveCount(1);

  editor = await open('PS5');
  let message = '';
  page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss(); });
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  expect(message).toContain('Mogelijk dubbele game');
  await expect(editor).toBeVisible();
  await expect(status).toHaveCount(1);
  page.once('dialog', async dialog => { await dialog.accept(); });
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(status).toHaveCount(2);

  editor = await open('Switch');
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(status).toHaveCount(3);
});

test('W13: serie-import waarschuwt op gekozen platform, niet op aparte editie', async ({ page }) => {
  await createEmptyVault(page, true);
  await page.getByRole('button', { name: 'Game toevoegen', exact: true }).click();
  let editor = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
  const title = 'Synthetisch testspel W13';
  await editor.getByLabel('Titel', { exact: true }).fill(title);
  await editor.getByLabel('Platforms (komma-gescheiden)', { exact: true }).fill('PS5');
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toBeHidden();
  await page.getByRole('button', { name: 'Game toevoegen', exact: true }).click();
  editor = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
  await editor.getByRole('button', { name: /^Hele serie toevoegen Bijvoorbeeld alle Professor Layton-games in één keer/ }).click();
  const search = page.getByRole('dialog', { name: 'Serie toevoegen', exact: true });
  await search.getByRole('searchbox', { name: 'Naam van de serie', exact: true }).fill('Synthetische serie');
  await search.getByRole('button', { name: 'Zoeken', exact: true }).click();
  const series = page.getByRole('dialog', { name: 'Synthetische serie', exact: true });
  const same = series.getByRole('checkbox', { name: title, exact: true });
  const remaster = series.getByRole('checkbox', { name: title + ' (Remastered)', exact: true });
  await expect(same).not.toBeChecked();
  await expect(remaster).toBeChecked();
  const group = series.getByRole('group', { name: 'Platforms van ' + title, exact: true });
  await group.getByRole('button', { name: 'PS5', exact: true }).click();
  await group.getByRole('button', { name: 'Switch', exact: true }).click();
  await same.check();
  await group.getByRole('button', { name: 'PS5', exact: true }).click();
  let message = '';
  page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss(); });
  await series.getByRole('button', { name: '2 games toevoegen', exact: true }).click();
  expect(message).toContain('Mogelijk dubbele games');
  await expect(series).toBeVisible();
  await group.getByRole('button', { name: 'PS5', exact: true }).click();
  await series.getByRole('button', { name: '2 games toevoegen', exact: true }).click();
  await expect(series).toBeHidden();
  await expect(page.getByRole('button', { name: title + ': Backlog. Tik voor Bezig', exact: true })).toHaveCount(2);
  await expect(page.getByRole('button', { name: title + ' (Remastered): Backlog. Tik voor Bezig', exact: true })).toHaveCount(1);
});

test('W20: statusfilters op 320 CSS-px behouden toetsenbordfocus en tikvlak', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await createEmptyVault(page);
  const group = page.getByRole('group', { name: 'Status', exact: true });
  const backlog = group.getByRole('button', { name: 'Backlog: 0', exact: true });
  await expect(backlog).toBeVisible();
  expect((await backlog.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await backlog.focus();
  await page.keyboard.press('Enter');
  await expect(backlog).toBeFocused();
  await expect(backlog).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  const playing = group.getByRole('button', { name: 'Bezig: 0', exact: true });
  await expect(playing).toBeFocused();
  await page.keyboard.press('Space');
  await expect(playing).toBeFocused();
  await expect(playing).toHaveAttribute('aria-pressed', 'true');
  await expect(backlog).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Game toevoegen', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('W13: gekoppelde versie mag bewust hetzelfde platform hebben', async ({ page }) => {
  await createEmptyVault(page);
  const title = 'Synthetische versie W13';
  await page.getByRole('button', { name: 'Game toevoegen', exact: true }).click();
  const first = page.getByRole('dialog', { name: 'Game toevoegen', exact: true });
  await first.getByLabel('Titel', { exact: true }).fill(title);
  await first.getByLabel('Platforms (komma-gescheiden)', { exact: true }).fill('PS5');
  await first.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(first).toBeHidden();
  await page.locator('button.gb-body').filter({ has: page.locator('.gb-title', { hasText: /^Synthetische versie W13$/ }) }).click();
  const detail = page.getByRole('dialog', { name: title, exact: true });
  await expect(detail.locator('.gb-d-message')).toContainText('De informatie kon niet worden opgehaald');
  await detail.getByRole('button', { name: 'Versie toevoegen', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Versie toevoegen', exact: true });
  await editor.getByLabel('Titel', { exact: true }).fill(title);
  await editor.getByLabel('Platforms (komma-gescheiden)', { exact: true }).fill('PS5');
  const status = page.getByRole('button', { name: title + ': Backlog. Tik voor Bezig', exact: true, includeHidden: true });
  let message = '';
  page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss(); });
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  expect(message).toContain('Mogelijk dubbele game');
  await expect(editor).toBeVisible();
  await expect(status).toHaveCount(1);
  page.once('dialog', async dialog => dialog.accept());
  await editor.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(detail.getByRole('button', { name: title + ', PS5, Backlog. Open details', exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Terug', exact: true }).click();
  await expect(status).toHaveCount(2);
});

test('W13: Controle Series signaleert dubbele kandidaten binnen dezelfde batch', async ({ page }) => {
  await createEmptyVault(page, 'check');
  await page.getByRole('navigation', { name: 'Schermen', exact: true }).getByRole('button', { name: 'Controle 1', exact: true }).click();
  await page.getByRole('tab', { name: 'Series', exact: true }).click();
  await page.getByRole('button', { name: 'Series controleren', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Synthetisch testspel W13', exact: true }).check();
  await page.getByRole('checkbox', { name: 'SYNTHETISCH TESTSPEL W13', exact: true }).check();
  const add = page.getByRole('button', { name: '2 games toevoegen', exact: true });
  let message = '';
  page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss(); });
  await add.click();
  expect(message).toContain('Mogelijk dubbele games');
  await expect(add).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Synthetisch testspel W13', exact: true })).toBeChecked();
  page.once('dialog', async dialog => dialog.accept());
  await add.click();
  await page.getByRole('button', { name: 'Overzicht', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Synthetisch testspel W13: Backlog. Tik voor Bezig', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'SYNTHETISCH TESTSPEL W13: Backlog. Tik voor Bezig', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^3 van 3 games$/ })).toBeVisible();
});
