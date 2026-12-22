import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Filters');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}

test('filter panel: hidden groups, summary chip, pin to page, unpin in Settings', async ({ page }) => {
  await openSample(page);
  // only "Filter ▾" on the page (no tags yet → My tags hidden)
  await expect(page.locator('.filters .fgroup[data-group]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.fpgroup[data-group="year"]').getByRole('button', { name: '2026' }).click();
  await page.keyboard.press('Escape');
  const n = Number((await page.getByTestId('shown-count').innerText()).split(' ')[0]);
  expect(n).toBeLessThan(50);
  await expect(page.getByRole('button', { name: /^Filter \(1 on\)/ })).toBeVisible();
  // summary chip clears just that group
  await page.getByRole('button', { name: 'Clear Year filter' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  // pin Year → on the page, survives reload
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.getByRole('button', { name: 'Pin Year to the list page' }).click();
  await expect(page.locator('.filters > .fgroup[data-group="year"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('.filters > .fgroup[data-group="year"]')).toBeVisible();
  // Settings → List filters: untick Year
  await page.locator('.side-nav').getByRole('link', { name: /^Settings/ }).click();
  const yearBox = page.locator('.set-card', { hasText: 'List filters' }).getByLabel('Year');
  await yearBox.click(); // saved, then shown (async), so wait for it rather than uncheck()
  await expect(yearBox).not.toBeChecked();
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await expect(page.locator('.filters > .fgroup[data-group="year"]')).toHaveCount(0);
});
