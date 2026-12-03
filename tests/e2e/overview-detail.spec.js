import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const password = 'synthetisch-testwachtwoord-2026';
const seed = [
  ['modern', 'Testserie', 'Testspel Alfa', ['PS5'], 'backlog'],
  ['modern', 'Testserie', 'Testspel Beta', ['Switch'], 'playing'],
  ['retro', 'Andere serie', 'Testspel Gamma', ['PS5'], 'backlog'],
];
async function setup(page) {
  await page.route('**/js/seed.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'export const SEED = ' + JSON.stringify(seed) + ';',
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
  await expect(detail.locator('.gb-d-tile').filter({ has: done }).locator('.gb-d-note').last()).toContainText('Uitgespeeld');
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
  await expect(detail.locator('.gb-d-tile').filter({ has: done }).locator('.gb-d-note').last()).toContainText('Uitgespeeld');
});
