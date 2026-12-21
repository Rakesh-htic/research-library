import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 3');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
const editor = (page: Page) => page.getByRole('textbox', { name: /My notes \(Markdown\)|\(Markdown\)/ });
const preview = (page: Page) => page.locator('.ed-prev');

test('write a note with LaTeX, colours and shortcuts; it renders and survives reload', async ({ page }) => {
  await openSample(page);
  await page.locator('tbody tr').first().getByRole('button', { name: '+ Write' }).click();
  const ed = editor(page);
  await expect(ed).toBeFocused();
  await page.keyboard.type('Law $M\\ddot x + Kx = F$ is {red|passive} and ==safe==\n');
  await page.keyboard.press('Control+b');
  await page.keyboard.type('strong');
  await expect(preview(page).locator('.katex')).toHaveCount(1);
  await expect(preview(page).locator('.c-red')).toHaveText('passive');
  await expect(preview(page).locator('mark')).toHaveText('safe');
  await expect(preview(page).locator('strong')).toHaveText('strong');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.ed')).toHaveCount(0);
  const cell = page.locator('tbody tr').first().locator('.c-notes');
  await expect(cell.locator('.katex')).toHaveCount(1);
  await expect(page.locator('.stat', { hasText: 'papers with my notes' }).locator('b')).toHaveText('1');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('tbody tr').first().locator('.c-notes .c-red')).toHaveText('passive');
  // reopening shows the saved source, and typing appends to it
  await page.locator('tbody tr').first().locator('.c-notes .rcell').click();
  await expect(editor(page)).toContainText('{red|passive}');
});

test('toolbar: math buttons, display math, colour menu, help', async ({ page }) => {
  await openSample(page);
  await page.locator('tbody tr').first().getByRole('button', { name: '+ Write' }).click();
  await expect(editor(page)).toBeFocused();
  await page.getByRole('button', { name: 'Display math (Ctrl+Shift+M)' }).click();
  await expect(preview(page).locator('.math-d .katex-display')).toHaveCount(1);
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n');
  await page.getByRole('button', { name: 'Text colour' }).click();
  await page.getByRole('button', { name: 'Text colour teal' }).click();
  await expect(preview(page).locator('.c-teal')).toHaveText('text');
  await page.getByRole('button', { name: 'Formatting help' }).click();
  await expect(page.getByText('{hl-green|text}')).toBeVisible();
});

test('Prev / Next walk the filtered list; delete from the editor', async ({ page }) => {
  await openSample(page);
  const titles = await page.locator('tbody .c-title a.ptitle').allInnerTexts();
  await page.locator('tbody tr').first().getByRole('button', { name: '+ Write' }).click();
  await expect(page.locator('.ed-title h2')).toHaveText(titles[0]!);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('first');
  await page.getByRole('button', { name: 'Next paper' }).click();
  await expect(page.locator('.ed-title h2')).toHaveText(titles[1]!);
  await expect(page.locator('.ed-pos')).toHaveText('2 / 50');
  await page.getByRole('button', { name: 'Previous paper' }).click();
  await expect(preview(page)).toContainText('first'); // saved when moving away
  await expect(editor(page)).toHaveText('first'); // and loaded back into the source
  await page.getByRole('button', { name: 'Delete paper' }).click();
  await expect(page.locator('.ed')).toHaveCount(0);
  await expect(page.locator('.stat', { hasText: 'in the list' }).locator('b')).toHaveText('49');
  await expect(page.locator('tbody .c-title a.ptitle').first()).not.toHaveText(titles[0]!);
});

test('writing tabs: text column and template text label', async ({ page }) => {
  await openSample(page);
  await page.evaluate(async () => {
    const api = (window as unknown as { RLAPI: { library: { open(id: string): Promise<{ engine: { apply(o: unknown[]): void } }> } } }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    s.engine.apply([
      { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'Control law', type: 'text', order: 1 } },
      { op: 'set', col: 'coldefs', id: 'c2', doc: { name: 'Paper card', type: 'template', order: 2, fields: [{ id: 'f1', label: 'Hardware', type: 'text', options: [] }] } },
    ]);
  });
  await page.locator('tbody tr').first().locator('.c-col').first().getByRole('button', { name: '+ Write' }).click();
  await expect(page.getByRole('tab', { name: 'Control law' })).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('$\\tau = J^\\top F$');
  await page.getByRole('tab', { name: 'Paper card › Hardware' }).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('UR5e + ATI');
  await page.getByRole('tab', { name: 'My notes' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const row = page.locator('tbody tr').first();
  await expect(row.locator('.c-col').first().locator('.katex')).toHaveCount(1);
  await expect(row.locator('.c-col').nth(1).locator('.tplv dt')).toHaveText(['Hardware']);
  await expect(row.locator('.c-col').nth(1).locator('.tplv dd')).toContainText('UR5e + ATI');
  // search finds template text
  await page.getByLabel('Search papers').fill('col:"Paper card › Hardware"~ati');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
});

test('typing is one undo step; Ctrl+Z inside the editor undoes typing only', async ({ page }) => {
  await openSample(page);
  await page.locator('tbody tr').first().getByRole('button', { name: '+ Write' }).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('abc');
  await page.keyboard.press('Control+z'); // CodeMirror undo
  await expect(preview(page)).toContainText('Preview appears here');
  await page.keyboard.type('kept');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('tbody tr').first().locator('.c-notes')).toContainText('kept');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z'); // app undo: removes the note
  await expect(page.locator('tbody tr').first().locator('.c-notes')).not.toContainText('kept');
});
