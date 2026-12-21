import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Marks');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const row = (page: Page, i: number) => page.locator('tbody tr').nth(i);

test('status and stars in the table; filter and sort by them', async ({ page }) => {
  await openSample(page);
  const t0 = await row(page, 0).locator('.c-title a.ptitle').innerText();
  const t3 = await row(page, 3).locator('.c-title a.ptitle').innerText();
  // status menu
  await row(page, 0).getByRole('combobox', { name: /^Status of/ }).selectOption({ label: 'Reading' });
  await expect(row(page, 0).getByRole('combobox', { name: /^Status of/ })).toHaveValue('reading');
  // stars
  await row(page, 3).getByRole('radiogroup', { name: /^Relevance of/ }).getByRole('radio', { name: '5 of 5' }).click();
  await row(page, 0).getByRole('radiogroup', { name: /^Relevance of/ }).getByRole('radio', { name: '3 of 5' }).click();
  // sort by relevance: 5 first
  await page.getByRole('button', { name: /^Relevance/ }).first().click();
  await expect(row(page, 0).locator('.c-title a.ptitle')).toHaveText(t3);
  await expect(row(page, 1).locator('.c-title a.ptitle')).toHaveText(t0);
  // filters
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.fpgroup[data-group="status"]').getByRole('button', { name: 'Reading' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.fpgroup[data-group="stars"]').getByRole('button', { name: '★★★★ or more' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  // synced
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole('combobox', { name: `Status of ${t0}` })).toHaveValue('reading');
});

test('Details panel marks with keys: 1–5 stars, S next status, F flag; flag chip in the list', async ({ page }) => {
  await openSample(page);
  const t0 = await row(page, 0).locator('.c-title a.ptitle').innerText();
  await row(page, 0).locator('.c-title a.ptitle').click();
  const d = page.getByTestId('details');
  await expect(d.getByRole('radiogroup', { name: 'Status' })).toBeVisible();
  await page.locator('.list-head h1').click();
  await page.keyboard.press('4');
  await expect(d.getByRole('radiogroup', { name: `Relevance of ${t0}` }).getByRole('radio', { name: '4 of 5' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('s');
  await expect(d.getByRole('radio', { name: 'To read' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('s');
  await expect(d.getByRole('radio', { name: 'Reading' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('f');
  await expect(d.getByRole('button', { name: 'Important' })).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 0).locator('.mk-flag')).toHaveText('Important');
  await d.getByRole('button', { name: 'Must cite' }).click();
  await expect(row(page, 0).locator('.mk-flag')).toHaveText(['Important', 'Must cite']);
  // undo one step
  await page.locator('.list-head h1').click();
  await page.keyboard.press('Control+z');
  await expect(row(page, 0).locator('.mk-flag')).toHaveText(['Important']);
});

test('settings: rename a status step, add a flag; View can hide the columns', async ({ page }) => {
  await openSample(page);
  await page.locator('.side-nav').getByRole('link', { name: /^Settings/ }).click();
  const card = page.locator('.set-card', { hasText: 'Marks' });
  await card.getByLabel('Rename Cited').fill('In my thesis');
  await card.getByLabel('Rename Cited').press('Enter');
  await card.getByLabel('New flag').fill('Disagree');
  await card.getByRole('button', { name: 'Add' }).nth(1).click();
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await expect(row(page, 0).getByRole('combobox', { name: /^Status of/ }).locator('option', { hasText: 'In my thesis' })).toHaveCount(1);
  await row(page, 0).locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('details').getByRole('button', { name: 'Disagree' })).toBeVisible();
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: /^View/ }).click();
  await page.getByTestId('view-panel').getByLabel('Relevance').uncheck();
  await page.keyboard.press('Escape');
  await expect(page.locator('thead')).not.toContainText('Relevance');
  await expect(page.locator('thead')).toContainText('Status');
});
