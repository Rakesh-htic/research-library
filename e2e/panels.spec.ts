import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

// 2.10: resizable reader, paper panel size / full screen / PDF beside, panel templates.
async function openWithPdf(page: Page) {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Panels');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const row = page.locator('tbody tr').first();
  const title = await row.locator('.c-title a.ptitle').innerText();
  const doi = (await row.locator('.c-ref').innerText()).trim();
  await page.setInputFiles('#rl-pdf-input', [{ name: 'r.pdf', mimeType: 'application/pdf', buffer: Buffer.from(paperPdf({ title, doi, body: 'Panels body text.', extraPages: 1 })) }]);
  await expect(page.getByTestId('pdf-log')).toContainText('Attached');
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  return { row, title };
}
const width = (page: Page, sel: string) => page.locator(sel).evaluate(el => el.getBoundingClientRect().width);

test('reader: drag the divider (kept after reload), keyboard, double-click resets, swap sides', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 850 });
  const { row } = await openWithPdf(page);
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(2);
  const sep = page.getByRole('separator', { name: 'Resize PDF and notes' });
  const before = await width(page, '.reader-notes');
  const b = (await sep.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 200);
  await page.mouse.down();
  await page.mouse.move(b.x - 250, b.y + 200, { steps: 5 });
  await page.mouse.up();
  const after = await width(page, '.reader-notes');
  expect(after).toBeGreaterThan(before + 200);
  await page.reload();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(2);
  expect(Math.abs((await width(page, '.reader-notes')) - after)).toBeLessThan(4);
  // keyboard: ← makes the notes wider (they're on the right)
  await sep.focus();
  const v0 = Number(await sep.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowLeft');
  expect(Number(await sep.getAttribute('aria-valuenow'))).toBeGreaterThan(v0);
  await sep.dblclick();
  await expect(sep).toHaveAttribute('aria-valuenow', '0.42');
  // swap: notes on the left
  await page.getByRole('button', { name: 'Swap sides' }).click();
  const notesX = await page.locator('.reader-notes').evaluate(el => el.getBoundingClientRect().x);
  const pdfX = await page.locator('.reader-pdf').evaluate(el => el.getBoundingClientRect().x);
  expect(notesX).toBeLessThan(pdfX);
});

test('paper panel: resize, full screen with the PDF beside, Esc back', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 850 });
  const { row, title } = await openWithPdf(page);
  await row.locator('.c-title a.ptitle').click();
  const d = page.getByTestId('details');
  await expect(d.getByRole('heading', { name: title })).toBeVisible();
  const w0 = await width(page, '[data-testid="details"]');
  const edge = d.getByRole('separator', { name: 'Resize paper panel' });
  await edge.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); // left edge: ← = wider
  expect(await width(page, '[data-testid="details"]')).toBeGreaterThan(w0 + 80);
  await d.getByRole('button', { name: 'Full screen' }).click();
  await expect(d).toHaveClass(/details-full/);
  await expect(d.getByTestId('pdf-viewer').locator('.pdfpage').first()).toBeVisible(); // PDF beside
  await d.getByRole('button', { name: 'PDF beside' }).click();
  await expect(d.getByTestId('pdf-viewer')).toHaveCount(0);
  await page.locator('.details-title').click();
  await page.keyboard.press('Escape');
  await expect(d).not.toHaveClass(/details-full/);
  await expect(d).toBeVisible();
});

test('panel templates: hide a section, new template for one paper, use for all', async ({ page }) => {
  const { row } = await openWithPdf(page);
  await page.locator('.side-nav').getByRole('link', { name: /^Layout/ }).click();
  const card = page.getByRole('region', { name: 'Paper panel' });
  await card.getByLabel('Tags', { exact: true }).uncheck();
  await card.getByRole('button', { name: 'Move My notes up' }).click();
  await card.getByRole('button', { name: '+ New template' }).click();
  await card.getByLabel('Template name').fill('Review');
  await card.getByLabel('Template name').press('Enter');
  await expect(card.getByRole('tab', { name: 'Review' })).toHaveAttribute('aria-selected', 'true');
  await card.getByLabel('Tags', { exact: true }).check(); // Review shows tags again
  // Standard (all papers): no Tags section; My notes before My columns
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await row.locator('.c-title a.ptitle').click();
  const d = page.getByTestId('details');
  await expect(d.locator('.details-sec h3', { hasText: 'Tags' })).toHaveCount(0);
  const heads = await d.locator('.details-sec h3').allTextContents();
  expect(heads.indexOf('My notes')).toBeLessThan(heads.indexOf('My columns'));
  // this paper uses Review
  await d.getByLabel('Panel template').selectOption({ label: 'Review' });
  await expect(d.locator('.details-sec h3', { hasText: 'Tags' })).toHaveCount(1);
  await page.locator('tbody tr').nth(1).locator('.c-title a.ptitle').click();
  await expect(d.locator('.details-sec h3', { hasText: 'Tags' })).toHaveCount(0); // others keep Standard
  // Review for all
  await d.getByRole('link', { name: 'Customise this panel…' }).click();
  await card.getByRole('tab', { name: 'Review' }).click();
  await card.getByRole('button', { name: 'Use for all papers' }).click();
  await expect(card.getByRole('tab', { name: /Review · all papers/ })).toBeVisible();
});
