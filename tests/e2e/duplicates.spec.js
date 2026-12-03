import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('W13: waarschuwing annuleren of bewust aparte kaart toevoegen', async ({ page }) => {
  await page.route('**/js/seed.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'export const SEED = [];',
  }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, route => route.abort());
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
