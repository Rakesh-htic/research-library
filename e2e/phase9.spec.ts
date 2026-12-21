import { expect, test, type Page } from '@playwright/test';

const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');

async function openSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 9');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
}

test.describe('PWA', () => {
  test.use({ serviceWorkers: 'allow' });

  test('installable: manifest + icons; service worker controls the page', async ({ page, request }) => {
    await page.goto('./');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const m = await (await request.get(new URL(href!, page.url()).href)).json();
    expect(m).toMatchObject({ name: 'Research Library', display: 'standalone', start_url: '/research-library/' });
    expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    expect((await request.get(new URL('icon-512.png', page.url()).href)).ok()).toBe(true);
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active);
    await page.reload();
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  });

  test('offline: the app opens, edits wait on this device, then sync when back online', async ({ page, context }) => {
    await openSample(page);
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active);
    await page.reload(); // now controlled by the service worker
    await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
    // edit offline: delete a paper
    await page.locator('tbody tr').first().getByRole('button', { name: /^Delete: / }).click();
    await expect(stat(page, 'in the list')).toHaveText('49');
    await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'offline');
    await expect(page.getByTestId('sync')).toContainText('1 change waiting');
    // math and PDFs need lazy chunks: they come from the cache too
    await page.locator('tbody tr').first().locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
    await expect(page.getByRole('textbox', { name: /\(Markdown\)/ })).toBeFocused();
    await page.keyboard.type('Offline $x^2$');
    await expect(page.locator('.ed-prev .katex')).toHaveCount(1);
    await page.getByRole('button', { name: 'Done' }).click();
    // back online → pushed
    await context.setOffline(false);
    await expect(page.getByTestId('offline-banner')).toHaveCount(0);
    await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });
    await page.reload();
    await expect(stat(page, 'in the list')).toHaveText('49');
    // the note went to the paper that moved up after the delete
    await expect(stat(page, 'papers with my notes')).toHaveText('1');
    await expect(page.locator('tbody tr').first().locator('.c-notes .katex')).toHaveCount(1);
  });
});

test('conflict review: link under the sync chip, keep both', async ({ page }) => {
  await openSample(page);
  const title = await page.locator('tbody tr').first().locator('.c-title a.ptitle').innerText();
  await page.evaluate(async () => {
    const api = (window as unknown as { RLAPI: { library: { open(id: string): Promise<{ engine: { apply(o: unknown[], m?: unknown): void; collections: Record<string, Record<string, unknown>> } }> } } }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    const pid = Object.keys(s.engine.collections.papers!).sort()[0]!;
    s.engine.apply([
      { op: 'set', col: 'notes', id: pid, doc: { text: 'this device text', updated: '' } },
      { op: 'set', col: 'conflicts', id: 'x1', doc: { col: 'notes', docId: pid, path: ['text'], local: 'this device text', remote: 'other device **text**', t: new Date().toISOString() } },
    ]);
  });
  await expect(page.getByTestId('conflict-link')).toHaveText('1 conflict: review');
  await page.getByTestId('conflict-link').click();
  const item = page.getByTestId('conflict');
  await expect(item).toContainText('My notes');
  await expect(item.locator('strong')).toHaveText('text');
  await item.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByText('No conflicts.')).toBeVisible();
  await expect(page.getByTestId('conflict-link')).toHaveCount(0);
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await page.getByLabel('Search papers').fill('note:"other device"');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  expect(title).toBeTruthy();
});

test('sign-in hour runs out: sync pauses quietly (no window), edits wait, Resume pushes them', async ({ page }) => {
  await openSample(page);
  await page.evaluate(() => {
    const a = (window as unknown as { RLAPI: { auth: { expired: boolean; renewOnClick: boolean } } }).RLAPI.auth;
    a.renewOnClick = false; // like a background sync with no click
    a.expired = true;
  });
  await page.locator('tbody tr').first().getByRole('button', { name: /^Delete: / }).click();
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'auth', { timeout: 10_000 });
  await expect(page.getByTestId('sync')).toContainText('Sync paused, 1 change waiting');
  await expect(page.getByTestId('sync-paused')).toContainText('Your changes are kept on this device');
  await page.getByRole('button', { name: 'Resume sync' }).click();
  await expect(page.getByTestId('sync-paused')).toHaveCount(0);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 15_000 });
  await page.reload();
  await expect(stat(page, 'in the list')).toHaveText('49');
});

test('laptop was locked (pass expired): a click renews it, no "session expired"', async ({ page }) => {
  await openSample(page);
  await page.evaluate(() => {
    (window as unknown as { RLAPI: { auth: { expired: boolean } } }).RLAPI.auth.expired = true;
  });
  await page.locator('tbody tr').first().getByRole('button', { name: /^Delete: / }).click();
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await expect(page.getByTestId('sync-paused')).toHaveCount(0);
  await expect(stat(page, 'in the list')).toHaveText('49');
});
