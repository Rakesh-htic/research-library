import { expect, test } from '@playwright/test';

// a 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('images & videos: add a picture and a YouTube link in Details, view, caption, delete (undo)', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', r => r.fulfill({ body: '<html><body>player</body></html>', contentType: 'text/html' }));
  await page.route('https://i.ytimg.com/**', r => r.fulfill({ body: PNG, contentType: 'image/png' }));
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Media');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  const m = page.getByTestId('media');
  await m.getByLabel('Choose images or videos').setInputFiles([{ name: 'setup photo.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(m.getByRole('button', { name: /^Open image/ })).toBeVisible();
  await expect(m.locator('.mx-thumb img')).toHaveCount(1);
  // a link
  await m.getByRole('button', { name: '+ Link' }).click();
  await page.getByLabel('YouTube or Vimeo link').fill('https://youtu.be/dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(m.getByRole('button', { name: /^Open link/ })).toBeVisible();
  // view the picture, caption it
  await m.getByRole('button', { name: /^Open image/ }).click();
  const v = page.getByTestId('media-viewer');
  await expect(v.locator('img')).toBeVisible();
  await page.getByLabel('Caption').fill('Robot and phantom');
  await page.getByLabel('Caption').blur();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(v.locator('iframe')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('dialog')).toContainText('Robot and phantom');
  // delete → undo
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(m.locator('.mx-thumb')).toHaveCount(1);
  await page.locator('.list-head h1').click();
  await page.keyboard.press('Control+z');
  await expect(m.locator('.mx-thumb')).toHaveCount(2);
  // synced
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('media').locator('.mx-thumb')).toHaveCount(2);
});
