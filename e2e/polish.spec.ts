import { expect, test, type Page } from '@playwright/test';
import { paperPdf } from '../tests/fixtures/makePdf';

async function openSample(page: Page, name = 'Polish') {
  await page.route('https://api.openalex.org/**', r => r.fulfill({ json: { results: [] } }));
  await page.route('https://api.crossref.org/**', r => r.fulfill({ status: 404, body: '' }));
  await page.route('https://api.datacite.org/**', r => r.fulfill({ status: 404, body: '' }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const addTag = async (page: Page, row: number, name: string) => {
  const r = page.locator('tbody tr').nth(row);
  await r.getByRole('button', { name: '+ Tag' }).click();
  await r.getByLabel('Add a tag').fill(name);
  await r.getByLabel('Add a tag').press('Enter');
  await expect(r.getByRole('button', { name: `Remove tag ${name}` })).toBeVisible();
};
const chips = (page: Page) => page.locator('.fgroup[data-group="tags"] .chip[draggable]');

test('tag typo: removing it from its last paper deletes the tag; undo brings it back', async ({ page }) => {
  await openSample(page);
  await addTag(page, 0, 'tagg');
  await page.locator('tbody tr').first().getByRole('button', { name: 'Remove tag tagg' }).click();
  await addTag(page, 0, 'tag');
  await expect(chips(page)).toHaveText(['tag']);
  await page.locator('body').click({ position: { x: 600, y: 5 } });
  await page.keyboard.press('Control+z'); // undo "tag"
  await page.keyboard.press('Control+z'); // undo the removal → "tagg" is back
  await expect(chips(page)).toHaveText(['tagg']);
});

test('arrange tags: drag a chip in the filter bar, or ↑↓ in Tags ▾; order used everywhere', async ({ page }) => {
  await openSample(page);
  for (const t of ['alpha', 'beta', 'gamma']) await addTag(page, 0, t);
  await expect(chips(page)).toHaveText(['alpha', 'beta', 'gamma']);
  await chips(page).nth(2).dragTo(chips(page).nth(0));
  await expect(chips(page)).toHaveText(['gamma', 'alpha', 'beta']);
  await expect(page.locator('tbody tr').first().locator('.c-tags .tag:not(.tag-auto)')).toHaveText([/gamma/, /alpha/, /beta/]);
  await page.getByRole('button', { name: /^Tags \(/ }).click();
  await page.getByRole('button', { name: 'Move beta up' }).click();
  await page.keyboard.press('Escape');
  await expect(chips(page)).toHaveText(['gamma', 'beta', 'alpha']);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(chips(page)).toHaveText(['gamma', 'beta', 'alpha']);
});

test('stats: hidden by default, ⓘ shows them, "Always show" puts the bar back', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await openSample(page);
  await expect(page.locator('.stats')).toHaveCount(0);
  await page.getByRole('button', { name: 'Database info' }).click();
  await expect(page.locator('.stats-pop .stat', { hasText: 'in the list' }).locator('b')).toHaveText('50');
  await page.getByLabel('Always show on the page').check();
  await page.keyboard.press('Escape');
  await expect(page.locator('.stats:not(.stats-pop)')).toBeVisible();
  await page.reload();
  await expect(page.locator('.stats:not(.stats-pop)')).toBeVisible();
  await ctx.close();
});

test('sticky notes float: drag to move, corner to resize, minimise to a tab; synced', async ({ page }) => {
  await openSample(page);
  await page.getByRole('button', { name: '+ Sticky note' }).click();
  await page.getByLabel('Sticky note text').fill('Read **Hogan** first');
  await page.getByRole('button', { name: 'Done' }).click();
  const note = page.getByTestId('sticky');
  await expect(note.locator('strong')).toHaveText('Hogan');
  const b0 = (await note.boundingBox())!;
  // move by the top bar
  const bar = note.locator('.stk-bar-top');
  const g = (await bar.boundingBox())!;
  await page.mouse.move(g.x + 10, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10 - 150, g.y + g.height / 2 + 80, { steps: 6 });
  await page.mouse.up();
  // resize by the corner
  const c = (await note.locator('.stk-resize').boundingBox())!;
  await page.mouse.move(c.x + 5, c.y + 5);
  await page.mouse.down();
  await page.mouse.move(c.x + 105, c.y + 65, { steps: 6 });
  await page.mouse.up();
  const b1 = (await note.boundingBox())!;
  expect(Math.round(b1.x)).toBe(Math.round(b0.x - 150));
  expect(Math.round(b1.width)).toBe(Math.round(b0.width + 100));
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  const b2 = (await page.getByTestId('sticky').boundingBox())!;
  expect([Math.round(b2.x), Math.round(b2.y), Math.round(b2.width), Math.round(b2.height)]).toEqual([Math.round(b1.x), Math.round(b1.y), Math.round(b1.width), Math.round(b1.height)]);
  // minimise → tab → open again
  await page.getByRole('button', { name: 'Minimise sticky note' }).click();
  await expect(page.getByTestId('sticky')).toHaveCount(0);
  await page.getByRole('button', { name: /Read \*\*Hogan/ }).click();
  await expect(page.getByTestId('sticky')).toBeVisible();
});

test('new database: pick any emoji (grid or typed)', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByRole('button', { name: /^Icon: 📚/ }).click();
  await page.getByTestId('emoji-picker').getByRole('tab', { name: 'Science' }).click();
  await page.getByTestId('emoji-picker').getByRole('radio', { name: '🔬' }).click();
  await expect(page.getByRole('button', { name: /^Icon: 🔬/ })).toBeVisible();
  await page.getByRole('button', { name: /^Icon: 🔬/ }).click();
  await page.getByLabel('Type or paste any emoji').fill('🦩');
  await page.getByRole('button', { name: 'Use 🦩' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Flamingo');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Switch database' })).toContainText('🦩');
});

test('dropped PDF of a related paper is NOT matched to the paper whose title words it merely contains', async ({ page }) => {
  await openSample(page);
  const row = page.locator('tbody tr').first();
  const title = await row.locator('.c-title a.ptitle').innerText();
  // page 1 of another paper whose abstract happens to use every word of the first paper's title, scattered
  const words = title.split(/\s+/).reverse().join(' and also ');
  await page.setInputFiles('#rl-pdf-input', [{ name: 'other.pdf', mimeType: 'application/pdf', buffer: Buffer.from(paperPdf({ title: 'A different study of sensorless interaction', body: words })) }]);
  await expect(page.getByTestId('pdf-log')).toContainText(/Not sure which paper|Check the card/);
  await expect(row.getByRole('link', { name: 'PDF', exact: true })).toHaveCount(0);
});
