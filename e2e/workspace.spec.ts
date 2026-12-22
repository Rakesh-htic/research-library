import { expect, test, type Page } from '@playwright/test';

const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');
async function signIn(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
}
async function newDb(page: Page, name: string, sample = true) {
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  if (sample) {
    await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
    await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  }
}
const home = (page: Page) => page.getByRole('link', { name: 'Home: all databases' }).click();
const tick = (page: Page, i: number) => page.locator('tbody tr').nth(i).getByRole('checkbox').check();

test('copy selected papers to a new database; move into an existing one with Replace / Keep old', async ({ page }) => {
  await signIn(page);
  await newDb(page, 'Source');
  const t0 = await page.locator('tbody tr').nth(0).locator('.c-title a.ptitle').innerText();
  // a note on paper 0 travels along
  await page.locator('tbody tr').nth(0).locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await expect(page.getByRole('textbox', { name: /\(Markdown\)/ })).toBeFocused();
  await page.keyboard.type('travels along');
  await page.getByRole('button', { name: 'Done' }).click();
  await tick(page, 0);
  await tick(page, 1);
  await page.getByRole('button', { name: 'Copy to… (2)' }).click();
  await page.getByRole('radio', { name: 'A new database' }).check();
  await page.getByLabel('New database name').fill('Target');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('xfer-result')).toContainText('Copied 2 to “Target”');
  await page.getByRole('button', { name: 'Open “Target”' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('2 shown');
  await expect(stat(page, 'papers with my notes')).toHaveText('1');
  // back to Source: move papers 0..2 into Target → 2 already there
  await home(page);
  await page.getByRole('link', { name: /Source/ }).first().click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await tick(page, 0);
  await tick(page, 1);
  await tick(page, 2);
  await page.getByRole('button', { name: 'Move to… (3)' }).click();
  await page.getByLabel('Target database').selectOption({ label: '📚 Target' });
  await page.getByRole('button', { name: 'Next' }).click();
  const dups = page.getByTestId('xfer-dups');
  await expect(dups).toContainText('2 of these are already in “Target”');
  await dups.locator('li', { hasText: t0 }).getByRole('radio', { name: 'Replace' }).check();
  await page.getByRole('button', { name: 'Move 3 papers' }).click();
  await expect(page.getByTestId('xfer-result')).toContainText('Moved 2 to “Target”, 1 replaced, 1 kept as they were');
  await page.keyboard.press('Escape');
  await expect(stat(page, 'in the list')).toHaveText('47');
  await expect(page.getByRole('button', { name: /^Copy to/ })).toHaveCount(0); // selection cleared
  await home(page);
  await page.getByRole('link', { name: /Target/ }).first().click();
  await expect(page.getByTestId('shown-count')).toHaveText('3 shown');
});

test('View ▾: hide / show columns (synced), rows per page', async ({ page }) => {
  await signIn(page);
  await newDb(page, 'View');
  await page.getByRole('button', { name: /^View/ }).click();
  const panel = page.getByTestId('view-panel');
  await panel.getByLabel('Venue').uncheck();
  await panel.getByLabel('DOI / arXiv / ID').uncheck();
  await page.keyboard.press('Escape');
  await expect(page.locator('thead')).not.toContainText('Venue');
  await expect(page.getByRole('button', { name: 'View: columns shown' })).toContainText('2 hidden');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('thead')).not.toContainText('DOI / arXiv');
  await page.getByRole('button', { name: /^View/ }).click();
  await page.getByTestId('view-panel').getByLabel('Venue').check();
  await page.getByTestId('view-panel').getByLabel('Rows per page').selectOption('25');
  await page.keyboard.press('Escape');
  await expect(page.locator('thead')).toContainText('Venue');
  await expect(page.locator('tbody tr')).toHaveCount(25);
});

test('Recent: opened / read / edited papers, synced; Recently used filter', async ({ page }) => {
  await signIn(page);
  await newDb(page, 'Recent');
  const t1 = await page.locator('tbody tr').nth(1).locator('.c-title a.ptitle').innerText();
  const t3 = await page.locator('tbody tr').nth(3).locator('.c-title a.ptitle').innerText();
  // open paper 1 in the editor (opened), tag paper 3 (edited)
  await page.locator('tbody tr').nth(1).locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const row3 = page.locator('tbody tr').nth(3);
  await row3.getByRole('button', { name: '+ Tag' }).click();
  await row3.getByLabel('Add a tag').fill('look again');
  await row3.getByLabel('Add a tag').press('Enter');
  await page.locator('.side-nav').getByRole('link', { name: /^Recent/ }).click();
  const list = page.getByTestId('recent');
  await expect(list.locator('.recent-row').first()).toContainText(t3);
  await expect(list.locator('.recent-row').first()).toContainText('Edited');
  await expect(list).toContainText(t1);
  await page.getByRole('button', { name: 'Edited', exact: true }).click();
  await expect(list.locator('.recent-row')).toHaveCount(1);
  // synced: survives a fresh browser profile (localStorage cleared, Drive kept)
  await page.waitForTimeout(5600);
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rl-recent:')).forEach(k => localStorage.removeItem(k)));
  await page.reload();
  await expect(page.getByTestId('recent').locator('.recent-row')).toHaveCount(2);
  // filter in the list
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.locator('.fpgroup[data-group="recent"]').getByRole('button', { name: 'Today' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shown-count')).toHaveText('2 shown');
});

test('sticky notes: add, write (Markdown + LaTeX), colour, fold away, delete + undo', async ({ page }) => {
  await signIn(page);
  await newDb(page, 'Sticky');
  await page.getByRole('button', { name: '+ Sticky note' }).click();
  await page.getByLabel('Sticky note text').fill('Check **Hogan** 1985: $Z = Ms^2 + Bs + K$');
  await page.getByRole('button', { name: 'Done' }).click();
  const card = page.getByTestId('sticky');
  await expect(card.locator('strong')).toHaveText('Hogan');
  await expect(card.locator('.katex')).toHaveCount(1);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.getByTestId('sticky')).toHaveCount(1);
  await page.getByRole('button', { name: /Notes \(1\)/ }).click(); // fold
  await expect(page.getByTestId('sticky')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('sticky')).toHaveCount(0); // remembered
  await page.getByRole('button', { name: /Notes \(1\)/ }).click();
  await page.getByRole('button', { name: 'Delete sticky note' }).click();
  await expect(page.getByTestId('sticky')).toHaveCount(0);
  await page.locator('body').click({ position: { x: 600, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('sticky')).toHaveCount(1);
});
