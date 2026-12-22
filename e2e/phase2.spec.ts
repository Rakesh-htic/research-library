import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 2');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');
const search = async (page: Page, q: string) => {
  await page.getByLabel('Search papers').fill(q);
  await page.waitForTimeout(250); // search is debounced
};

test('search, advanced syntax, filters', async ({ page }) => {
  await openSample(page);
  await search(page, 'year:2026');
  const n2026 = Number((await page.getByTestId('shown-count').innerText()).split(' ')[0]);
  expect(n2026).toBeGreaterThan(0);
  expect(n2026).toBeLessThan(50);
  await search(page, '-year:2026');
  await expect(page.getByTestId('shown-count')).toHaveText(`${50 - n2026} shown`);
  await search(page, '"no such phrase anywhere"');
  await expect(page.getByTestId('shown-count')).toHaveText('0 shown');
  await expect(page.getByText('No papers match.')).toBeVisible();
  await search(page, '');
  // kind chip off
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.fpgroup[data-group="kind"]').getByRole('button', { name: 'Journal' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Clear Type filter' })).toBeVisible();
  const afterKind = Number((await page.getByTestId('shown-count').innerText()).split(' ')[0]);
  expect(afterKind).toBeLessThan(50);
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  // syntax help
  await page.getByRole('button', { name: 'Search syntax help' }).click();
  await expect(page.getByText('col:"Robot"=UR5e')).toBeVisible();
});

test('delete: 🗑 on a row → Undo pop-up; select several → Delete selected; Trash → Restore', async ({ page }) => {
  await openSample(page);
  const first = page.locator('tbody tr').first();
  const title = await first.locator('.c-title a.ptitle').innerText();
  await first.getByRole('button', { name: `Delete: ${title}` }).click();
  await expect(stat(page, 'in the list')).toHaveText('49');
  await expect(page.locator('tbody .c-title a.ptitle', { hasText: title })).toHaveCount(0);
  await page.locator('.undo-btn').click();
  await expect(stat(page, 'in the list')).toHaveText('50');
  await page.waitForTimeout(700); // separate undo step
  // select two rows → Delete selected
  await page.locator('tbody tr').nth(0).getByRole('checkbox').check();
  await page.locator('tbody tr').nth(1).getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Delete selected (2)' }).click();
  await expect(stat(page, 'in the list')).toHaveText('48');
  await expect(page.getByText('In Trash for 30 days.')).toBeVisible();
  // select all on the page, then clear
  await page.getByLabel('Select all on this page').check();
  await expect(page.getByRole('button', { name: 'Delete selected (48)' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(page.getByRole('button', { name: /^Delete selected/ })).toHaveCount(0);
  // Trash → Restore
  await page.locator('.side-nav').getByRole('link', { name: /^Trash/ }).click();
  await expect(page.getByText('Cleared automatically after 30 days.', { exact: false })).toBeVisible();
  await page.getByTestId('trash').getByRole('button', { name: 'Restore' }).first().click();
  await expect(stat(page, 'in the list')).toHaveText('50');
});

test('tags: add, filter, bulk, rename, delete', async ({ page }) => {
  await openSample(page);
  const row = page.locator('tbody tr').first();
  await row.getByRole('button', { name: '+ Tag' }).click();
  await row.getByLabel('Add a tag').fill('Energy tank');
  await row.getByLabel('Add a tag').press('Enter');
  await expect(row.getByRole('button', { name: 'Remove tag Energy tank' })).toBeVisible();
  await expect(stat(page, 'my tags')).toHaveText('1');
  // filter by my tag
  await page.locator('.fgroup[data-group="tags"]').getByRole('button', { name: 'Energy tank' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await page.getByRole('button', { name: /Clear filters/ }).click();
  // bulk: tag the whole page (50 rows ≤ 100 per page)
  await page.getByLabel('Tag to add to this page').selectOption({ label: 'Energy tank' });
  await page.getByRole('button', { name: 'Add to all shown' }).click();
  await expect(stat(page, 'papers I tagged')).toHaveText('50');
  // Tags ▾ panel: rename + delete
  await page.getByRole('button', { name: /^Tags \(/ }).click();
  await expect(page.locator('.ttable tbody tr')).toHaveCount(1);
  await expect(page.locator('.ttable tbody tr td').nth(3)).toHaveText('50');
  const name = page.getByLabel('Rename tag Energy tank');
  await name.fill('Passivity');
  await name.press('Enter');
  await expect(page.getByLabel('Rename tag Passivity')).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Remove from 50 papers' }).click();
  await expect(stat(page, 'my tags')).toHaveText('0');
  await expect(stat(page, 'papers I tagged')).toHaveText('0');
});

test('sort by header, pagination with rows-per-page setting', async ({ page }) => {
  await openSample(page);
  await page.getByRole('button', { name: /^Title/ }).click();
  const titles = await page.locator('tbody .c-title a.ptitle').allInnerTexts();
  expect(titles).toEqual([...titles].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
  await page.locator('.side-nav').getByRole('link', { name: /^Layout/ }).click();
  await page.getByLabel('Rows per page').selectOption('25');
  await page.getByRole('link', { name: /^All papers/ }).click();
  await expect(page.locator('tbody tr')).toHaveCount(25);
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Next →' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
});

test('copy shown rows as TSV', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSample(page);
  await search(page, 'year:2026');
  await page.getByRole('button', { name: 'Copy shown rows (TSV)' }).click();
  await expect(page.getByText(/Copied \d+ rows/)).toBeVisible();
  const tsv = await page.evaluate(() => navigator.clipboard.readText());
  const lines = tsv.split('\n');
  expect(lines[0]).toBe('Date\tTitle\tVenue\tKind\tID\tLink\tMy tags\tAuto tags\tMy notes');
  expect(lines.slice(1).every(l => l.startsWith('2026'))).toBe(true);
});

