import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Layout');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}

test('sidebar folds to icons (button and Ctrl+B), remembered after reload', async ({ page }) => {
  await openSample(page);
  const shell = page.locator('.shell');
  await page.getByRole('button', { name: 'Hide sidebar' }).click();
  await expect(shell).toHaveClass(/side-min/);
  await expect(page.locator('.side-nav').getByRole('link', { name: 'History' })).toBeVisible(); // icon, named for screen readers
  await page.reload();
  await expect(shell).toHaveClass(/side-min/);
  await page.locator('body').click({ position: { x: 300, y: 5 } });
  await page.keyboard.press('Control+b');
  await expect(shell).not.toHaveClass(/side-min/);
  await expect(page.locator('.side-nav').getByRole('link', { name: /^History/ })).toContainText('History');
});

test('column widths: drag a header edge, saved (synced) and kept after reload; double-click resets', async ({ page }) => {
  await openSample(page);
  const th = page.locator('thead th', { hasText: 'Title' });
  const before = (await th.boundingBox())!.width;
  const grip = page.getByRole('separator', { name: /Resize Title/ });
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 120, g.y + g.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await th.boundingBox())!.width).toBeGreaterThan(before + 100);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect.poll(async () => (await page.locator('thead th', { hasText: 'Title' }).boundingBox())!.width).toBeGreaterThan(before + 100);
  await page.getByRole('separator', { name: /Resize Title/ }).dblclick();
  await expect.poll(async () => Math.round((await page.locator('thead th', { hasText: 'Title' }).boundingBox())!.width)).toBe(Math.round(before));
});
