import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

async function openReader(page: Page) {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Ink');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const row = page.locator('tbody tr').first();
  const title = await row.locator('.c-title a.ptitle').innerText();
  const doi = (await row.locator('.c-ref').innerText()).trim();
  await page.setInputFiles('#rl-pdf-input', [{ name: 'k.pdf', mimeType: 'application/pdf', buffer: Buffer.from(paperPdf({ title, doi, extraPages: 1 })) }]);
  await expect(page.getByTestId('pdf-log')).toContainText('Attached');
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(2);
}
/** Drag across a box (mouse = pointer events). */
async function scribble(page: Page, box: { x: number; y: number; width: number; height: number }, fy = 0.4) {
  const y = box.y + box.height * fy;
  await page.mouse.move(box.x + box.width * 0.2, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.05), y + (i % 2 ? 6 : -6));
  await page.mouse.up();
}

test('pen on a PDF page: draw, it stays after reload; eraser removes it; undo brings it back', async ({ page }) => {
  await openReader(page);
  const v = page.getByTestId('pdf-viewer');
  await v.getByRole('button', { name: 'Pen', exact: true }).click();
  const ink = v.locator('.pdfpage').first().getByTestId('ink');
  await scribble(page, (await ink.boundingBox())!);
  await expect(ink.locator('path[data-stroke]')).toHaveCount(1);
  // highlighter pen
  await v.getByRole('button', { name: 'Highlighter pen' }).click();
  await scribble(page, (await ink.boundingBox())!, 0.6);
  await expect(ink.locator('path.ink-hl[data-stroke]')).toHaveCount(1);
  await expect(page.locator('.appbar').getByTestId('sync')).toBeVisible(); // reader: sync shows in the top bar (2.9)
  await page.waitForTimeout(2600); // pushed (2 s after the last change)
  await page.reload();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage').first().getByTestId('ink').locator('path[data-stroke]')).toHaveCount(2);
  // eraser over the first stroke
  const v2 = page.getByTestId('pdf-viewer');
  await v2.getByRole('button', { name: 'Eraser' }).click();
  const ink2 = v2.locator('.pdfpage').first().getByTestId('ink');
  await scribble(page, (await ink2.boundingBox())!);
  await expect(ink2.locator('path[data-stroke]')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(ink2.locator('path[data-stroke]')).toHaveCount(2);
});

test('sketch pages beside the notes: new page, write, add a page, delete a page', async ({ page }) => {
  await openReader(page);
  const np = page.getByTestId('notes-pane');
  await np.getByRole('tab', { name: 'Sketch' }).click();
  await np.getByRole('button', { name: '+ New sketch page' }).click();
  const pad = page.getByTestId('sketchpad');
  await expect(pad.getByRole('button', { name: 'Pen', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const ink = pad.locator('figure').first().getByTestId('ink');
  await scribble(page, (await ink.boundingBox())!);
  await expect(ink.locator('path[data-stroke]')).toHaveCount(1);
  await pad.getByRole('button', { name: '+ Page' }).click();
  await expect(pad.locator('figure')).toHaveCount(2);
  await pad.getByRole('button', { name: 'Delete sketch page 1' }).click();
  await expect(pad.locator('figure')).toHaveCount(1);
  await expect(pad.locator('figure').first().getByTestId('ink').locator('path[data-stroke]')).toHaveCount(0);
});
