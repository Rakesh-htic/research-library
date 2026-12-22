import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

// Synthetic PDFs only. Lookups are mocked (no network).
const OA_NEW = {
  id: 'https://openalex.org/W777',
  doi: 'https://doi.org/10.5555/pdf.new',
  title: 'Fractional passivity observers for robotic polishing',
  publication_date: '2024-06-01',
  type: 'article',
  primary_location: { source: { display_name: 'Example Journal', type: 'journal' } },
  authorships: [{ author: { display_name: 'Pat Example' } }],
};
async function mockApis(page: Page) {
  await page.route('https://api.openalex.org/**', r => {
    const u = decodeURIComponent(r.request().url());
    if (u.includes('doi:10.5555/pdf.new')) return r.fulfill({ json: OA_NEW });
    if (u.includes('works?')) return r.fulfill({ json: { results: [] } });
    return r.fulfill({ status: 404, json: {} });
  });
  await page.route('https://api.crossref.org/**', r => r.fulfill({ status: 404, body: '' }));
  await page.route('https://api.datacite.org/**', r => r.fulfill({ status: 404, body: '' }));
}
async function openSample(page: Page) {
  await mockApis(page);
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 7');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
/** First row: its title + DOI (sample DOIs are 10.5555/sample.NNN). */
async function firstPaper(page: Page) {
  const row = page.locator('tbody tr').first();
  return { row, title: await row.locator('.c-title a.ptitle').innerText(), doi: (await row.locator('.c-ref').innerText()).trim() };
}
const file = (name: string, bytes: Uint8Array) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
const addFiles = (page: Page, files: ReturnType<typeof file>[]) => page.setInputFiles('#rl-pdf-input', files);
const log = (page: Page) => page.getByTestId('pdf-log');

test('attach by DOI match; "Already exists" for the same file and for a paper that has a PDF; undo → trash', async ({ page }) => {
  await openSample(page);
  const { row, title, doi } = await firstPaper(page);
  await addFiles(page, [file('download (3).pdf', paperPdf({ title: 'Some other words', doi, extraPages: 2 }))]);
  await expect(log(page)).toContainText(`Attached to “${title.slice(0, 20)}`);
  await expect(log(page)).toContainText('pdfs/');
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
  // same file again
  await addFiles(page, [file('copy.pdf', paperPdf({ title: 'Some other words', doi, extraPages: 2 }))]);
  await expect(log(page)).toContainText('Already exists: this file is in your database');
  // a different file for the same paper → asked: Replace / Add as a new paper / Skip
  await addFiles(page, [file('v2.pdf', paperPdf({ title: 'Different bytes now', doi }))]);
  await expect(page.getByTestId('pdf-choice')).toContainText(title);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(log(page)).toContainText('keeps its PDF');
  await expect(log(page).getByRole('status')).toHaveText('1 attached · 2 already existed');
  // undo the attach → PDF moves to trash
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(row.getByRole('button', { name: /Attach a PDF/ })).toBeVisible();
  await page.locator('.side-nav').getByRole('link', { name: /^Trash/ }).click();
  await expect(page.getByTestId('trash')).toContainText('Moved file to trash');
  await page.getByRole('button', { name: 'Empty trash' }).click();
  await page.getByRole('button', { name: 'Click again: empty trash for good' }).click();
  await expect(page.getByText(/1 PDF deleted/)).toBeVisible();
});

test('unknown paper: online match adds it; no match → review card in Add paper', async ({ page }) => {
  await openSample(page);
  await addFiles(page, [file('new.pdf', paperPdf({ title: 'Fractional passivity observers for robotic polishing', doi: '10.5555/pdf.new' }))]);
  await expect(log(page)).toContainText('Added to your list as “Fractional passivity observers');
  await expect(page.locator('.stat', { hasText: 'in the list' }).locator('b')).toHaveText('51');
  await addFiles(page, [file('mystery.pdf', paperPdf({ title: 'A mysterious unpublished manuscript draft' }))]);
  await expect(log(page)).toContainText('Not sure which paper this is');
  const card = page.getByTestId('ap-card');
  await expect(card.getByLabel('Title')).toHaveValue('A mysterious unpublished manuscript draft');
  await expect(card).toContainText('mystery.pdf');
  await page.getByRole('button', { name: 'Add selected' }).click();
  await page.keyboard.press('Escape');
  await expect(log(page)).toContainText('Added to your list as “A mysterious unpublished');
  await expect(page.locator('.stat', { hasText: 'in the list' }).locator('b')).toHaveText('52');
});

test('row + PDF attaches to that paper (warns when it looks like another paper); drop anywhere works', async ({ page }) => {
  await openSample(page);
  const { row, title } = await firstPaper(page);
  const chooser = page.waitForEvent('filechooser');
  await row.getByRole('button', { name: /Attach a PDF/ }).click();
  await (await chooser).setFiles(file('anything.pdf', paperPdf({ title: 'Unrelated title text here' })));
  // the PDF does not look like this paper → asked first
  await expect(page.getByTestId('pdf-check')).toContainText(title);
  await expect(page.getByRole('dialog')).toContainText('title was not found');
  await page.getByRole('button', { name: 'Attach anyway' }).click();
  await expect(log(page)).toContainText(`Attached to “${title.slice(0, 20)}`);
  // drop a second file for paper 2 (matched by DOI)
  const row2 = page.locator('tbody tr').nth(1);
  const doi2 = (await row2.locator('.c-ref').innerText()).trim();
  const bytes = Array.from(paperPdf({ title: 'Dropped file', doi: doi2 }));
  await page.evaluate(b => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(b)], 'dropped.pdf', { type: 'application/pdf' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(row2.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
});

test('viewer: pages render, search, highlight a selection, comment, side panel; split view in the editor', async ({ page }) => {
  await openSample(page);
  const { row, doi } = await firstPaper(page);
  await addFiles(page, [file('v.pdf', paperPdf({ title: 'Viewer test paper title', doi, body: 'The energy tank keeps the admittance controller passive at all times.', extraPages: 2 }))]);
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  const v = page.getByTestId('pdf-viewer');
  await expect(v.locator('.pdfpage')).toHaveCount(3);
  await expect(v.locator('.pdfv-go')).toHaveAttribute('placeholder', '1');
  await expect(v.locator('.pdfv-page')).toContainText('/ 3');
  await expect(v.locator('.pdfpage').first().locator('.textLayer span').first()).toBeVisible();
  // search
  await v.getByLabel('Search in PDF').fill('passivity');
  await expect(v.getByTestId('search-count')).toHaveText(/^1 of \d+$/);
  await expect(v.locator('mark.hit.cur')).toHaveCount(1);
  // select text and highlight
  const span = v.locator('.pdfpage').first().locator('.textLayer span', { hasText: 'energy tank' });
  await span.selectText();
  await span.dispatchEvent('mouseup', { bubbles: true });
  await page.getByRole('button', { name: 'Highlight green' }).click();
  const list = v.getByTestId('ann-list');
  await expect(list.locator('.ann')).toHaveCount(1);
  await expect(list).toContainText('energy tank');
  await expect(v.locator('.hl-rect')).not.toHaveCount(0);
  await list.getByRole('button', { name: '+ Comment' }).click();
  await list.getByLabel('Comment').fill('Tank: $E > 0$');
  await list.getByLabel('Comment').blur();
  await expect(list.locator('.katex')).toHaveCount(1);
  await page.getByRole('button', { name: /Back to the list/ }).click();
  // searchable from the main search
  await page.getByLabel('Search papers').fill('has:highlights');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  // split view in the editor
  await page.locator('tbody tr').first().locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await page.getByRole('button', { name: 'Open PDF' }).click();
  await expect(page.locator('.ed-pdf').getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(3);
  await expect(page.locator('.ed-pdf').getByTestId('ann-list').locator('.ann')).toHaveCount(1);
});

test('rename all PDFs to a pattern (undoable)', async ({ page }) => {
  await openSample(page);
  const { doi } = await firstPaper(page);
  await addFiles(page, [file('r.pdf', paperPdf({ title: 'x y z w', doi }))]);
  await expect(log(page)).toContainText('pdfs/');
  await page.locator('.side-nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel(/File names/).fill('{id}');
  await page.getByLabel(/File names/).blur();
  await page.getByRole('button', { name: 'Rename all PDFs to pattern' }).click();
  await expect(page.getByText('Renamed 1 PDFs. Undo puts the old names back.')).toBeVisible();
  await page.locator('.side-nav').getByRole('link', { name: /^History/ }).click();
  await expect(page.getByTestId('history').locator('.hi').first()).toContainText('Rename PDFs to pattern');
});

test('PDF ▾ menu: replace (matching file → no question; wrong file → Cancel keeps the old one) and remove (undo brings it back)', async ({ page }) => {
  await openSample(page);
  const { row, title, doi } = await firstPaper(page);
  await addFiles(page, [file('first.pdf', paperPdf({ title, doi }))]);
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
  // wrong file → warning → Cancel: nothing changes
  let chooser = page.waitForEvent('filechooser');
  await row.getByRole('button', { name: `PDF options: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Replace PDF…' }).click();
  await (await chooser).setFiles(file('wrong.pdf', paperPdf({ title: 'Completely different study of bees', doi: '10.5555/other.999' })));
  await expect(page.getByRole('dialog')).toContainText('10.5555/other.999');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(log(page)).toContainText('Cancelled: not attached');
  // right file → replaced without a question
  chooser = page.waitForEvent('filechooser');
  await row.getByRole('button', { name: `PDF options: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Replace PDF…' }).click();
  await (await chooser).setFiles(file('better.pdf', paperPdf({ title, doi, extraPages: 3 })));
  await expect(log(page)).toContainText(`Replaced the PDF of “${title.slice(0, 20)}`);
  await expect(page.getByTestId('pdf-check')).toHaveCount(0);
  // remove → undo
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await row.getByRole('button', { name: `PDF options: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Remove PDF' }).click();
  await expect(row.getByRole('button', { name: /Attach a PDF/ })).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
});

test('PDF reader has its own address: Back closes it, Ctrl+F searches only the PDF, middle-click opens a new tab', async ({ page, context }) => {
  await openSample(page);
  const { row, title, doi } = await firstPaper(page);
  await addFiles(page, [file('r.pdf', paperPdf({ title, doi, body: 'Damping is adapted online. The damping law keeps it passive.', extraPages: 2 }))]);
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page).toHaveURL(/\/pdf\//);
  const v = page.getByTestId('pdf-viewer');
  await expect(v.locator('.pdfpage')).toHaveCount(3);
  await expect(page.locator('tbody tr')).toHaveCount(0); // nothing hidden behind the reader
  // Ctrl+F → the reader's own search; a word that is not in the PDF finds nothing
  await page.keyboard.press('Control+f');
  await expect(v.getByLabel('Search in PDF')).toBeFocused();
  await page.keyboard.type('Sample Transactions');
  await expect(v.getByTestId('search-count')).toHaveText('No matches');
  await v.getByLabel('Search in PDF').fill('damping');
  await expect(v.getByTestId('search-count')).toHaveText(/^1 of [2-9]/);
  await v.getByRole('button', { name: /Next match/ }).click();
  await expect(v.getByTestId('search-count')).toHaveText(/^2 of /);
  // Back closes the reader and the list is there again
  await page.goBack();
  await expect(page.getByTestId('pdf-viewer')).toHaveCount(0);
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  // middle-click → a new tab with only the reader (after this tab saved, so the new tab finds the PDF)
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  const [tab] = await Promise.all([context.waitForEvent('page'), row.getByRole('link', { name: 'PDF', exact: true }).click({ button: 'middle' })]);
  await tab.waitForLoadState();
  await expect(tab.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(3, { timeout: 15_000 });
  await expect(tab).toHaveTitle(new RegExp(title.slice(0, 20)));
});

test('clicking a title opens its Details panel; Ctrl+click opens it in a new tab', async ({ page, context }) => {
  await openSample(page);
  const { row, title } = await firstPaper(page);
  await row.locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('details').locator('.details-title')).toHaveText(title);
  await page.getByRole('button', { name: 'Close details' }).click();
  const [tab] = await Promise.all([context.waitForEvent('page'), row.locator('.c-title a.ptitle').click({ modifiers: ['Control'] })]);
  await tab.waitForLoadState();
  await expect(tab.getByTestId('details').locator('.details-title')).toHaveText(title, { timeout: 15_000 });
});
