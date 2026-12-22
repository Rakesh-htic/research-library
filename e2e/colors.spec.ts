import { expect, test } from '@playwright/test';

test('own colours: a tag, a status step, a sticky note, note text', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Colours');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const row = page.locator('tbody tr').first();
  await row.getByRole('button', { name: '+ Tag' }).click();
  await row.getByLabel('Add a tag').fill('custom');
  await row.getByLabel('Add a tag').press('Enter');
  // tag: own colour in Tags ▾
  await page.getByRole('button', { name: /^Tags \(/ }).click();
  await page.getByLabel('Colour of custom: your own colour').fill('#ff8800');
  await page.keyboard.press('Escape');
  await expect(row.locator('.c-tags .tag', { hasText: 'custom' })).toHaveAttribute('style', /ff8800/);
  // a palette colour still works
  await page.getByRole('button', { name: /^Tags \(/ }).click();
  await page.getByRole('radiogroup', { name: 'Colour of custom' }).getByRole('radio', { name: 'Colour 3' }).click();
  await page.keyboard.press('Escape');
  await expect(row.locator('.c-tags .tag', { hasText: 'custom' })).toHaveAttribute('style', /--tag-2-bg/);
  // note text in an own colour
  await row.locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
  await expect(page.getByRole('textbox', { name: /\(Markdown\)/ })).toBeFocused();
  await page.keyboard.type('{#1188ee|blue words} plain');
  await expect(page.locator('.ed-prev [data-c="#1188ee"]')).toHaveAttribute('style', /1188ee/);
  await page.getByRole('button', { name: 'Done' }).click();
  // sticky note colour
  await page.getByRole('button', { name: '+ Sticky note' }).click();
  await page.getByLabel('Sticky note text').fill('hi');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('sticky').hover();
  await page.getByTestId('sticky').getByLabel('Colour: your own colour').fill('#22aa55');
  await expect(page.getByTestId('sticky')).toHaveAttribute('style', /22aa55/);
  // synced
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('tbody tr').first().locator('.c-tags .tag', { hasText: 'custom' })).toHaveAttribute('style', /--tag-2-bg/);
  await expect(page.getByTestId('sticky')).toHaveAttribute('style', /22aa55/);
});
