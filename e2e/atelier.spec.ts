import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

async function openSample(page: Page, name = 'Atelier') {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const title = (page: Page, i: number) => page.locator('tbody tr').nth(i).locator('.c-title a.ptitle');

test('page header shows the view name and counts', async ({ page }) => {
  await openSample(page);
  await expect(page.locator('.list-head h1')).toHaveText('All papers');
  await expect(page.getByTestId('list-sub')).toContainText('50 papers');
});

test('Details panel: title click, everything about the paper, ↑ ↓ move, Esc closes, Read PDF opens the reader', async ({ page }) => {
  await openSample(page);
  const t0 = await title(page, 0).innerText();
  const t1 = await title(page, 1).innerText();
  const doi = (await page.locator('tbody tr').first().locator('.c-ref').innerText()).trim();
  await page.setInputFiles('#rl-pdf-input', [{ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(paperPdf({ title: t0, doi })) }]);
  await expect(page.getByTestId('pdf-log')).toContainText('Attached');
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await title(page, 0).click();
  const d = page.getByTestId('details');
  await expect(d.locator('.details-title')).toHaveText(t0);
  await expect(d).toContainText(doi);
  await expect(d.getByRole('link', { name: /Read PDF/ })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toHaveClass(/is-open/);
  // tag from the panel
  await d.getByRole('button', { name: '+ Tag' }).click();
  await d.getByLabel('Add a tag').fill('from details');
  await d.getByLabel('Add a tag').press('Enter');
  await expect(page.locator('tbody tr').first().getByRole('button', { name: 'Remove tag from details' })).toBeVisible();
  // keyboard
  await page.locator('.list-head h1').click();
  await page.keyboard.press('ArrowDown');
  await expect(d.locator('.details-title')).toHaveText(t1);
  await page.keyboard.press('ArrowUp');
  await expect(d.locator('.details-title')).toHaveText(t0);
  await d.getByRole('link', { name: /Read PDF/ }).click();
  await expect(page).toHaveURL(/\/pdf\//);
  await page.goBack();
  await expect(page.getByTestId('details')).toBeVisible();
  await page.locator('.list-head h1').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('details')).toHaveCount(0);
});

test('saved views: save search + filters, apply from the sidebar, delete (undo)', async ({ page }) => {
  await openSample(page);
  await page.getByLabel('Search papers').fill('year:2026');
  await expect(page.getByTestId('shown-count')).not.toHaveText('50 shown');
  const n = (await page.getByTestId('shown-count').innerText()).trim();
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.getByLabel('Name this view (search + filters)').fill('Newest');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.list-head h1')).toHaveText('Newest');
  await page.getByLabel('Search papers').fill('');
  await expect(page.locator('.list-head h1')).toHaveText('All papers');
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const side = page.locator('.side');
  await side.getByRole('button', { name: 'Newest', exact: true }).click();
  await expect(page.getByTestId('shown-count')).toHaveText(n);
  await expect(page.getByLabel('Search papers')).toHaveValue('year:2026');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(side.getByRole('button', { name: 'Newest', exact: true })).toBeVisible();
  await side.getByRole('button', { name: 'Delete view Newest' }).click();
  await expect(side.getByRole('button', { name: 'Newest', exact: true })).toHaveCount(0);
});

test('sidebar tags: click shows that tag’s papers', async ({ page }) => {
  await openSample(page);
  const row = page.locator('tbody tr').nth(2);
  await row.getByRole('button', { name: '+ Tag' }).click();
  await row.getByLabel('Add a tag').fill('ultrasound');
  await row.getByLabel('Add a tag').press('Enter');
  await page.locator('.side').getByRole('button', { name: /ultrasound/ }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
});
