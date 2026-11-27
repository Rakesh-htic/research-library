import { expect, test } from '@playwright/test';

test('landing page shows sign-in and version', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Research Library' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
  await expect(page.getByText(/v\d+\.\d+\.\d+/)).toBeVisible();
});

test('built page carries a strict CSP', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
});
