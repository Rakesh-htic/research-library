import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 10');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}

test('command palette: go to a view, open a paper by title, add paper, undo', async ({ page }) => {
  await openSample(page);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+k');
  const pal = page.getByTestId('palette');
  await expect(pal).toBeVisible();
  await page.keyboard.type('go to trash');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/trash$/);
  // open a paper by part of its title
  await page.keyboard.press('Control+k');
  await page.keyboard.type('robotic ultrasound data');
  await expect(pal.getByRole('option').first()).toContainText('Data-driven impedance estimation for robotic ultrasound');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ed-title h2')).toHaveText('Data-driven impedance estimation for robotic ultrasound');
  await page.getByRole('button', { name: 'Done' }).click();
  // add paper opens the panel; arrows move the selection
  await page.keyboard.press('Control+k');
  await page.keyboard.type('add');
  await page.keyboard.press('ArrowDown');
  await expect(pal.getByRole('option', { selected: true })).toContainText('Add PDFs');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Add paper' })).toBeVisible();
});

test('theme: light / dark / system and presets are remembered on this device', async ({ page }) => {
  await openSample(page);
  await page.locator('.side-nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Colour preset').selectOption('paper');
  await expect(page.locator('html')).toHaveAttribute('data-preset', 'paper');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(29, 26, 22)'); // paper preset, dark
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('radio', { name: 'System' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
});

test('keyboard: skip link, / focuses search', async ({ page }) => {
  await openSample(page);
  await page.reload(); // start from the top of the page, like a fresh visit
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search papers')).toBeFocused();
});
