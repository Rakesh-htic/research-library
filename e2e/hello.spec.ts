import { expect, test } from '@playwright/test';

test('hello page shows the app name and version', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Research Library' })).toBeVisible();
  await expect(page.getByTestId('version')).toContainText(/Version \d+\.\d+\.\d+/);
});

test('built page carries a strict CSP', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
});
