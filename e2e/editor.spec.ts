import { expect, test, type Page } from '@playwright/test';

// 2.11: "/" menu, selection bubble, Write / Split / Preview, hideable formatting bar. Same text syntax as before.
async function openEditor(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Editor');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await page.locator('tbody tr').first().getByRole('button', { name: '+ Write' }).click();
  const ed = page.getByRole('textbox', { name: /\(Markdown\)/ });
  await expect(ed).toBeFocused();
  return ed;
}
const preview = (page: Page) => page.locator('.ed-prev');
const slash = (page: Page) => page.locator('.cm-slash');

test('"/" menu inserts blocks; Esc closes the menu, not the editor', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.type('Dynamics\n');
  await page.keyboard.type('/eq', { delay: 40 });
  await expect(slash(page).getByRole('option')).toHaveText([/Equation/]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('M\\ddot x + Kx = F');
  await expect(preview(page).locator('.math-d .katex-display')).toHaveCount(1);
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n/hea', { delay: 40 });
  await expect(slash(page).getByRole('option')).toHaveCount(3);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter'); // Heading 2
  await page.keyboard.type('Results');
  await expect(preview(page).locator('h2')).toHaveText('Results');
  // Esc: menu closes, editor stays
  await page.keyboard.type('\n/', { delay: 40 });
  await expect(slash(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(slash(page)).toHaveCount(0);
  await expect(page.locator('.ed')).toBeVisible();
  // "and/or" and URLs don't open it; a click on an item works too
  await page.keyboard.press('Backspace');
  await page.keyboard.type('and/or ', { delay: 20 });
  await expect(slash(page)).toHaveCount(0);
  await page.keyboard.type('/', { delay: 40 });
  await slash(page).getByRole('option', { name: /To-do/ }).click();
  await page.keyboard.type('check gains');
  await expect(preview(page).locator('input[type=checkbox]')).toHaveCount(1);
});

test('selection bubble formats the selected text', async ({ page }) => {
  const ed = await openEditor(page);
  await page.keyboard.type('passive control');
  await page.keyboard.press('Shift+Home');
  const bubble = page.getByRole('toolbar', { name: 'Format selection' });
  await expect(bubble).toBeVisible();
  await bubble.getByRole('button', { name: 'Bold' }).click();
  await expect(preview(page).locator('strong')).toHaveText('passive control');
  await bubble.getByRole('button', { name: 'Colour', exact: true }).click();
  await bubble.getByRole('button', { name: 'Colour blue' }).click();
  await expect(ed).toHaveText('**{blue|passive control}**');
  await expect(preview(page).locator('strong .c-blue')).toHaveText('passive control');
  await page.keyboard.press('End');
  await expect(bubble).toHaveCount(0); // nothing selected
});

test('Write / Split / Preview and the formatting bar are remembered', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.type('Kept text');
  await page.getByRole('button', { name: 'Write only' }).click();
  await expect(preview(page)).toBeHidden();
  await page.getByRole('button', { name: 'Hide formatting bar' }).click();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await page.locator('tbody tr').first().locator('.c-notes .rcell').click();
  await expect(page.getByRole('button', { name: 'Write only' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show formatting bar' }).click();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  await page.getByRole('button', { name: 'Preview only' }).click();
  await expect(preview(page)).toContainText('Kept text');
  await expect(page.locator('.ed-src')).toBeHidden();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Write and preview' }).click();
  // More menu
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n');
  await page.getByRole('button', { name: 'More formatting' }).click();
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(preview(page).locator('table th')).toHaveCount(2);
});
