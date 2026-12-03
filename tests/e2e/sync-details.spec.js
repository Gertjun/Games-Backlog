import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('WP6.2: synchronisatiedetails tonen bekende mutatie, niet de seed-tijd, en bewaren de kluis', async ({ page }) => {
  const pw = 'synthetisch-testwachtwoord-2026';
  await page.route('**/js/seed.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'export const SEED = [["modern","Testserie","Testspel Alfa",["PS5"],"backlog"]];',
  }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, route => route.abort());
  await page.addInitScript(() => localStorage.setItem('games-backlog:bio-offer-dismissed', '1'));
  await page.goto('/');
  const setup = page.locator('#form-setup-new');
  await setup.locator('input[name="password"][type="password"]').fill(pw);
  await setup.locator('input[name="confirm"][type="password"]').fill(pw);
  await setup.getByRole('button', { name: 'Kluis aanmaken', exact: true }).click();
  await expect(page.locator('#screen-app')).toBeVisible();
  const dialog = page.getByRole('dialog', { name: 'Synchronisatie', exact: true });
  const open = async () => {
    await page.locator('#btn-sync').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Laatst bevestigd', { exact: true })).toBeVisible();
    await expect(dialog.locator('dd').first()).toHaveText('Onbekend');
    await expect(dialog.getByText('Laatste bekende gegevensmutatie', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Synchronisatie instellen', exact: true })).toBeVisible();
  };
  const close = async () => {
    await dialog.getByRole('button', { name: 'Sluiten', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  await open();
  await expect(dialog.locator('dd').nth(1)).toHaveText('Onbekend');
  await close();
  await page.getByRole('button', { name: 'Testspel Alfa: Backlog. Tik voor Bezig', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Bezig. Tik voor Uitgespeeld', exact: true })).toBeVisible();
  const before = await page.evaluate(async () => {
    const v = await import('/js/core/vault.js');
    await v.flush();
    const data = v.getData();
    const record = data.games.find(g => g.title === 'Testspel Alfa');
    return { data, revision: v.getRevision(), updatedAt: record.updatedAt };
  });
  expect(before.updatedAt).toBeGreaterThan(1);
  await open();
  await expect(dialog.locator('dd').nth(1).locator('time')).toHaveAttribute('datetime', new Date(before.updatedAt).toISOString());
  await close();
  expect(await page.evaluate(async () => {
    const v = await import('/js/core/vault.js');
    return { data: v.getData(), revision: v.getRevision() };
  })).toEqual({ data: before.data, revision: before.revision });
  await page.getByRole('button', { name: 'Vergrendelen', exact: true }).click();
  await expect(page.locator('#screen-lock')).toBeVisible();
  await page.reload();
  const unlock = page.locator('#form-unlock');
  await unlock.locator('input[name="password"][type="password"]').fill(pw);
  await unlock.getByRole('button', { name: 'Ontgrendelen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Testspel Alfa: Bezig. Tik voor Uitgespeeld', exact: true })).toBeVisible();
  await open();
  await expect(dialog.locator('dd').nth(1).locator('time')).toHaveAttribute('datetime', new Date(before.updatedAt).toISOString());
  await close();
});
