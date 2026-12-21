import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 5');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const goto = (page: Page, view: RegExp) => page.locator('.side-nav').getByRole('link', { name: view }).click();
const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');

async function makeTag(page: Page, name: string) {
  if (!(await page.locator('.pop-wide').count())) await page.getByRole('button', { name: /^Tags \(/ }).click();
  await page.getByLabel('New tag name').fill(name);
  await page.getByRole('button', { name: 'Create tag' }).click();
  await page.waitForTimeout(700); // separate undo steps
}

test('history lists changes newest first; Revert an old change; undo the revert', async ({ page }) => {
  await openSample(page);
  await makeTag(page, 'Alpha');
  await makeTag(page, 'Beta');
  await goto(page, /^History/);
  const rows = page.getByTestId('history').locator('.hi');
  await expect(rows.nth(0)).toContainText('Created tag “Beta”');
  await expect(rows.nth(1)).toContainText('Created tag “Alpha”');
  await expect(rows.nth(2)).toContainText('Sample papers');
  await expect(rows.nth(2)).toContainText('import');
  // revert the OLDER tag creation only
  await rows.nth(1).getByRole('button', { name: 'Revert' }).click();
  await expect(page.getByText('Reverted. Undo brings it back.')).toBeVisible();
  await expect(stat(page, 'my tags')).toHaveText('1');
  await expect(rows.nth(0)).toContainText('revert');
  await page.keyboard.press('Control+z');
  await expect(stat(page, 'my tags')).toHaveText('2');
});

test('history survives reload (read from the Drive log)', async ({ page }) => {
  await openSample(page);
  await makeTag(page, 'Kept');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await goto(page, /^History/);
  await expect(page.getByTestId('history').locator('.hi').first()).toContainText('Created tag “Kept”');
  // revert works on an action from a previous session
  await page.getByTestId('history').locator('.hi').first().getByRole('button', { name: 'Revert' }).click();
  await expect(stat(page, 'my tags')).toHaveText('0');
});

test('trash: deleted items appear, Restore brings them back, Empty trash (two clicks) clears the list', async ({ page }) => {
  await openSample(page);
  await makeTag(page, 'Gone');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: /Remove from 0 papers/ }).click();
  await expect(stat(page, 'my tags')).toHaveText('0');
  // write + delete a note
  await goto(page, /^All papers/);
  await page.locator('tbody tr').first().locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await expect(page.getByRole('textbox', { name: /\(Markdown\)/ })).toBeFocused();
  await page.keyboard.type('temporary note');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(700);
  await expect(stat(page, 'papers with my notes')).toHaveText('1');
  await page.locator('tbody tr').first().locator('.c-notes .rcell').click();
  await expect(page.getByRole('textbox', { name: /\(Markdown\)/ })).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(stat(page, 'papers with my notes')).toHaveText('0');

  await goto(page, /^Trash/);
  const items = page.getByTestId('trash').locator('.hi');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Deleted note on');
  await expect(items.nth(1)).toContainText('Deleted tag “Gone”');
  await items.nth(1).getByRole('button', { name: 'Restore' }).click();
  await expect(stat(page, 'my tags')).toHaveText('1');
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Empty trash' }).click();
  await page.getByRole('button', { name: 'Click again: empty trash for good' }).click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
  // the log still has everything
  await goto(page, /^History/);
  await expect(page.getByTestId('history')).toContainText('Deleted note on');
});

test('daily backups section', async ({ page }) => {
  await openSample(page);
  await goto(page, /^History/);
  await page.getByText('Daily backups').click();
  await expect(page.getByText(/No backups yet|Restore/).first()).toBeVisible();
});
