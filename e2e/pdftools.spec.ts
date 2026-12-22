import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

async function openReader(page: Page) {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Tools');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const row = page.locator('tbody tr').first();
  const title = await row.locator('.c-title a.ptitle').innerText();
  const doi = (await row.locator('.c-ref').innerText()).trim();
  const pdf = paperPdf({
    title,
    doi,
    body: 'The energy tank keeps the admittance controller passive.',
    extraPages: 2,
    extras: {
      links: [
        { page: 1, rect: [60, 560, 260, 580], toPage: 3 },
        { page: 1, rect: [60, 530, 260, 550], url: 'https://example.org/paper' },
      ],
      outline: [
        { title: 'Introduction', page: 1 },
        { title: 'Experiments', page: 3 },
      ],
    },
  });
  await page.setInputFiles('#rl-pdf-input', [{ name: 't.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) }]);
  await expect(page.getByTestId('pdf-log')).toContainText('Attached');
  await page.getByRole('button', { name: 'Close PDF log' }).click();
  await row.getByRole('link', { name: 'PDF', exact: true }).click();
  await expect(page.getByTestId('pdf-viewer').locator('.pdfpage')).toHaveCount(3);
  return page.getByTestId('pdf-viewer');
}

test('underline and strike-through; a comment pinned on the page', async ({ page }) => {
  const v = await openReader(page);
  const span = v.locator('.pdfpage').first().locator('.textLayer span', { hasText: 'energy tank' });
  await span.selectText();
  await span.dispatchEvent('mouseup', { bubbles: true });
  await page.getByRole('radio', { name: 'Underline' }).click();
  await page.getByRole('button', { name: 'Highlight green' }).click();
  await expect(v.locator('.hl-rect.hl-underline')).not.toHaveCount(0);
  // comment on the page
  await v.getByRole('button', { name: 'Comment on the page' }).click();
  const layer = v.locator('.pdfpage').first().getByTestId('tool-layer');
  const b = (await layer.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.7, b.y + b.height * 0.3);
  await expect(v.locator('.hl-note')).toHaveCount(1);
  await v.getByLabel('Comment', { exact: true }).fill('Check eq. (3) here');
  await v.getByLabel('Comment', { exact: true }).blur();
  await expect(v.getByTestId('ann-list')).toContainText('Check eq. (3) here');
  await expect(v.getByTestId('ann-list')).toContainText('Comment on the page');
});

test('outline and links jump inside the paper; go to page; dark pages', async ({ page }) => {
  const v = await openReader(page);
  await v.getByRole('button', { name: /Highlights panel/ }).click().catch(() => undefined);
  await v.getByRole('tab', { name: 'Outline' }).click();
  await v.getByRole('button', { name: 'Experiments' }).click();
  await expect(v.locator('.pdfv-go')).toHaveAttribute('placeholder', '3');
  await v.getByLabel('Page number (type to jump)').fill('1');
  await v.getByLabel('Page number (type to jump)').press('Enter');
  await expect(v.locator('.pdfv-go')).toHaveAttribute('placeholder', '1');
  // links on page 1
  await expect(v.locator('.pdfpage').first().locator('.linklayer a')).toHaveAttribute('href', 'https://example.org/paper');
  await v.locator('.pdfpage').first().locator('.linklayer button').click();
  await expect(v.locator('.pdfv-go')).toHaveAttribute('placeholder', '3');
  // dark pages, remembered
  await v.getByRole('button', { name: 'Dark pages' }).click();
  await expect(v).toHaveClass(/pdfv-dark/);
  await page.reload();
  await expect(page.getByTestId('pdf-viewer')).toHaveClass(/pdfv-dark/);
});

test('capture a figure: it lands in the paper’s Images & videos', async ({ page }) => {
  const v = await openReader(page);
  await v.getByRole('button', { name: 'Capture a figure' }).click();
  const layer = v.locator('.pdfpage').first().getByTestId('tool-layer');
  const b = (await layer.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.3, { steps: 5 });
  await page.mouse.up();
  await expect(v.getByRole('status').filter({ hasText: 'Images & videos' })).toBeVisible();
  await page.getByRole('button', { name: /Back to the list/ }).click();
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('media').getByRole('button', { name: /^Open image: Figure p1\.png/ })).toBeVisible();
});
