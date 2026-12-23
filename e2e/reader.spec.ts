import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

async function openWithPdf(page: Page) {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Reader');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const row = page.locator('tbody tr').first();
  const title = await row.locator('.c-title a.ptitle').innerText();
  const doi = (await row.locator('.c-ref').innerText()).trim();
  await page.setInputFiles('#rl-pdf-input', [{ name: 'r.pdf', mimeType: 'application/pdf', buffer: Buffer.from(paperPdf({ title, doi, body: 'The energy tank keeps the admittance controller passive at all times.', extraPages: 1 })) }]);
  await expect(page.getByTestId('pdf-log')).toContainText('Attached');
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(2);
  return { row, title };
}

test('reader: PDF + notes side by side; write sections; layouts; Esc back; the note keeps "## " sections', async ({ page }) => {
  const { row, title } = await openWithPdf(page);
  await expect(page.locator('.reader-title')).toHaveText(title);
  const np = page.getByTestId('notes-pane');
  await expect(np.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true');
  await np.getByRole('button', { name: '+ Write the summary' }).click();
  await expect(np.getByRole('textbox', { name: 'Summary (Markdown)' })).toBeFocused();
  await page.keyboard.type('Adapts **damping** online, $k$ from force.');
  await np.getByRole('button', { name: 'Done' }).click();
  await expect(np.locator('.np-read strong')).toHaveText('damping');
  await expect(np.locator('.np-read .katex')).toHaveCount(1);
  await expect(np.getByRole('tab', { name: 'Summary' })).toHaveClass(/has/);
  // another section
  await np.getByRole('tab', { name: 'Method' }).click();
  await np.getByRole('button', { name: '+ Write the method' }).click();
  await page.keyboard.type('Sigmoid on dF/dt.');
  await np.getByRole('tab', { name: 'All' }).click();
  await expect(np.locator('.np-read h2')).toHaveText(['Summary', 'Method']);
  // layouts
  await page.getByRole('radio', { name: 'Notes', exact: true }).click();
  await expect(page.getByTestId('pdf-viewer')).toHaveCount(0);
  await page.getByRole('radio', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('notes-pane')).toHaveCount(0);
  await page.getByRole('radio', { name: 'PDF + notes' }).click();
  // Esc → back to the list; the list cell shows the whole note
  await page.locator('.reader-title').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await expect(row.locator('.c-notes')).toContainText('Sigmoid on dF/dt');
  await expect(row.locator('.c-notes h2')).toHaveText(['Summary', 'Method']);
});

test('a highlight goes into the notes (Quotes) with its page', async ({ page }) => {
  await openWithPdf(page);
  const v = page.getByTestId('pdf-viewer');
  const span = v.locator('.pdfpage').first().locator('.textLayer span', { hasText: 'energy tank' });
  await span.selectText();
  await span.dispatchEvent('mouseup', { bubbles: true });
  await page.getByRole('button', { name: 'Highlight yellow' }).click();
  await v.getByRole('button', { name: 'Add this highlight to the notes (Quotes)' }).click();
  const np = page.getByTestId('notes-pane');
  await np.getByRole('tab', { name: 'Quotes' }).click();
  await expect(np.locator('.np-read blockquote')).toContainText('(p. 1)');
  await expect(np.getByRole('tab', { name: 'Quotes' })).toHaveClass(/has/);
});

test('settings: own note sections', async ({ page }) => {
  await openWithPdf(page);
  await page.locator('.reader-title').click();
  await page.keyboard.press('Escape');
  await page.locator('.side-nav').getByRole('link', { name: /^Layout/ }).click();
  await page.getByLabel('Note sections (one section per line)').fill('Idea\nExperiment\nVerdict');
  await page.getByRole('button', { name: 'Save sections' }).click();
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await page.locator('tbody tr').first().getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('notes-pane').getByRole('tab')).toHaveText(['Idea', 'Experiment', 'Verdict', 'Pen notes', 'Other', 'All']);
});
