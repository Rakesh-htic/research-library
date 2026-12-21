import { expect, test, type Page } from '@playwright/test';

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 4');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
}
// My columns is a floating panel above the table ("Columns ▾"); "List" closes it
async function goto(page: Page, view: RegExp) {
  const panel = page.locator('.pop-wide');
  if (String(view).includes('columns')) {
    if (!(await panel.count())) await page.getByRole('button', { name: /^Columns \(/ }).click();
    await expect(panel).toBeVisible();
  } else {
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  }
}
const firstRow = (page: Page) => page.locator('tbody tr').first();

test('create columns of every type; one-click suggestions; manage', async ({ page }) => {
  await openSample(page);
  await goto(page, /^My columns/);
  await page.getByLabel('Column name').fill('Sensor');
  await page.getByLabel('Column type').selectOption('choice');
  await page.getByLabel('Choices').fill('ATI Mini45, Robotiq FT300');
  await page.getByRole('button', { name: 'Create column' }).click();
  for (const s of ['Paper card', 'Robot', 'DOF', 'Experiment', 'Stability / passivity proof', 'Control law', 'Code available']) await page.getByRole('button', { name: `+ ${s}`, exact: true }).click();
  await expect(page.locator('.ctable tbody tr')).toHaveCount(8);
  await expect(page.locator('.stat', { hasText: 'my columns' }).locator('b')).toHaveText('8');
  // rename + reorder + hide
  const name = page.getByLabel('Rename column Sensor');
  await name.fill('F/T sensor');
  await name.press('Enter');
  await page.getByRole('button', { name: 'Move F/T sensor down' }).click();
  await expect(page.locator('.ctable tbody tr').nth(1).getByLabel(/Rename column/)).toHaveValue('F/T sensor');
  await page.getByLabel('Show DOF in table').uncheck();
  await goto(page, /^All papers/);
  await expect(page.locator('thead')).not.toContainText('DOF');
  await expect(page.locator('thead')).toContainText('F/T sensor');
});

test('edit values inline: number, yes/no, choice + new choice, date, link; filter and search', async ({ page }) => {
  await openSample(page);
  await goto(page, /^My columns/);
  for (const s of ['Robot', 'DOF', 'Stability / passivity proof', 'Code available']) await page.getByRole('button', { name: `+ ${s}`, exact: true }).click();
  await page.getByLabel('Column name').fill('Published');
  await page.getByLabel('Column type').selectOption('date');
  await page.getByRole('button', { name: 'Create column' }).click();
  await goto(page, /^All papers/);
  const row = firstRow(page);
  const title = await row.locator('.c-title a.ptitle').innerText();
  await row.getByLabel(`Robot: ${title}`).selectOption('UR5e');
  await row.getByLabel(`DOF: ${title}`).fill('7');
  await row.getByLabel(`DOF: ${title}`).press('Enter');
  await row.getByLabel(`Stability / passivity proof: ${title}`).selectOption('yes');
  await row.getByLabel(`Code available: ${title}`).fill('https://example.org/code');
  await row.getByLabel(`Code available: ${title}`).press('Enter');
  await row.getByLabel(`Published: ${title}`).fill('2025-03-01');
  // new choice on the second row
  const row2 = page.locator('tbody tr').nth(1);
  const t2 = await row2.locator('.c-title a.ptitle').innerText();
  await row2.getByLabel(`Robot: ${t2}`).selectOption('__new');
  await row2.getByLabel('New choice for Robot').fill('Xarm 7');
  await row2.getByLabel('New choice for Robot').press('Enter');
  await expect(row2.getByLabel(`Robot: ${t2}`)).toHaveValue('Xarm 7');
  // search + filter by column
  await page.getByLabel('Search papers').fill('col:DOF>6 col:"Stability / passivity proof"=yes');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await page.getByLabel('Search papers').fill('');
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.getByLabel('Filter by column').selectOption({ label: 'Robot' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shown-count')).toHaveText('2 shown');
  // values survive reload
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('.stat', { hasText: 'my columns' }).locator('b')).toHaveText('5');
  await page.getByLabel('Search papers').fill('col:Robot=ur5e');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
});

test('template: fill in the table (view shows filled labels only), add a label for every paper, edit in the editor', async ({ page }) => {
  await openSample(page);
  await goto(page, /^My columns/);
  await page.getByRole('button', { name: '+ Paper card', exact: true }).click();
  await goto(page, /^All papers/);
  const row = firstRow(page);
  await row.getByRole('button', { name: '+ Fill Paper card' }).click();
  await row.getByLabel('Paper card › Hardware', { exact: true }).fill('UR5e, $f_s = 1$ kHz');
  await row.getByLabel('Paper card › Guarantee proven').selectOption('yes');
  // add a label from the row: applies to every paper
  await row.getByLabel('New label', { exact: true }).fill('Phantom');
  await row.getByRole('button', { name: '+ Add label' }).click();
  await expect(row.getByLabel('Paper card › Phantom', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Done' }).click();
  const view = row.locator('.tplv');
  await expect(view.locator('dt')).toHaveText(['Hardware', 'Guarantee proven']);
  await expect(view.locator('.katex')).toHaveCount(1);
  await expect(view).toContainText('Yes');
  // second paper has the new label too (in the editor's form)
  await page.locator('tbody tr').nth(1).locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await expect(page.locator('.ed').getByLabel('Paper card › Phantom', { exact: true })).toBeVisible();
  await page.locator('.ed').getByLabel('Paper card › DOF').fill('6');
  await page.locator('.ed').getByLabel('Paper card › DOF').press('Enter');
  // template text label is also a writing tab
  await page.getByRole('tab', { name: 'Paper card › Limitation / open gap' }).click();
  await page.keyboard.type('No ++passivity++ proof');
  await page.getByRole('button', { name: 'Done' }).click();
  const v2 = page.locator('tbody tr').nth(1).locator('.tplv');
  await expect(v2.locator('dt')).toHaveText(['DOF', 'Limitation / open gap']);
  await expect(v2.locator('u')).toHaveText('passivity');
});

test('template labels in My columns: rename, retype, reorder, delete with values', async ({ page }) => {
  await openSample(page);
  await goto(page, /^My columns/);
  await page.getByRole('button', { name: '+ Paper card', exact: true }).click();
  const lab = page.getByLabel('Rename label Hardware');
  await lab.fill('Robot + sensor');
  await lab.press('Enter');
  await page.getByLabel('Type of label DOF').selectOption('choice');
  await page.getByLabel('Choices of DOF').fill('6, 7');
  await page.getByLabel('Choices of DOF').blur();
  await page.getByRole('button', { name: 'Move label DOF up' }).click();
  await expect(page.locator('.tfr').first().getByRole('textbox').first()).toHaveValue('DOF');
  await page.getByRole('button', { name: 'Remove label Loop rate (Hz)' }).click();
  await page.getByRole('button', { name: 'Remove label and its values' }).click();
  await expect(page.getByLabel('Rename label Loop rate (Hz)')).toHaveCount(0);
  // undo brings the label back
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await goto(page, /^My columns/);
  await expect(page.getByLabel('Rename label Loop rate (Hz)')).toBeVisible();
});

test('delete a column removes its values; undo restores them', async ({ page }) => {
  await openSample(page);
  await goto(page, /^My columns/);
  await page.getByRole('button', { name: '+ DOF', exact: true }).click();
  await goto(page, /^All papers/);
  const row = firstRow(page);
  const title = await row.locator('.c-title a.ptitle').innerText();
  await row.getByLabel(`DOF: ${title}`).fill('6');
  await row.getByLabel(`DOF: ${title}`).press('Enter');
  await goto(page, /^My columns/);
  await expect(page.locator('.ctable tbody tr td').nth(4)).toHaveText('1');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete column and 1 values' }).click();
  await expect(page.locator('.ctable tbody')).toContainText('No columns yet');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.ctable tbody tr td').nth(4)).toHaveText('1');
});
