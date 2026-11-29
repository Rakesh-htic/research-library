import { expect, test } from '@playwright/test';

// 5000 papers with notes, tags and a column: the list, search and filters stay responsive.
test('5000 papers: open, search, filter, sort, page', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Big');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByText('No papers yet')).toBeVisible();
  await page.evaluate(async () => {
    type Api = { library: { open(id: string): Promise<{ engine: { apply(o: unknown[], m?: unknown): void } }> }; makeSamplePapers(n: number): Promise<{ op: string; col: string; id: string; doc: Record<string, unknown> }[]> };
    const api = (window as unknown as { RLAPI: Api }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    const ops = await api.makeSamplePapers(5000);
    const extra: unknown[] = [{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 3 } }, { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'DOF', type: 'number', order: 1 } }];
    ops.filter(o => o.col === 'papers').forEach((o, i) => {
      if (i % 3 === 0) extra.push({ op: 'set', col: 'notes', id: o.id, doc: { text: `Note ${i} with $K_${i % 9}$ passivity`, updated: '' } });
      if (i % 5 === 0) extra.push({ op: 'set', col: 'papertags', id: o.id, doc: { tags: ['t1'] } });
      if (i % 2 === 0) extra.push({ op: 'set', col: 'colvals', id: o.id, doc: { vals: { c1: 6 + (i % 3) } } });
    });
    s.engine.apply([...ops, ...extra], { by: 'import', label: 'perf' });
  });
  await expect(page.locator('.stat', { hasText: 'in the list' }).locator('b')).toHaveText('5,000', { timeout: 20_000 });
  await expect(page.locator('tbody tr')).toHaveCount(100);
  const time = async (fn: () => Promise<void>) => {
    const t0 = Date.now();
    await fn();
    return Date.now() - t0;
  };
  // search (includes the 120 ms typing debounce)
  const tSearch = await time(async () => {
    await page.getByLabel('Search papers').fill('passivity tag:phri col:DOF>6');
    await expect(page.getByTestId('shown-count')).not.toHaveText('5,000 shown');
  });
  await page.getByRole('button', { name: /^Filter/ }).click();
  const tFilter = await time(async () => {
    await page.getByRole('button', { name: 'With notes' }).click();
    await expect(page.getByRole('button', { name: 'With notes' })).toHaveAttribute('aria-pressed', 'true');
  });
  await page.keyboard.press('Escape');
  await page.getByLabel('Search papers').fill('');
  const tSort = await time(async () => {
    await page.getByRole('button', { name: /^Title/ }).click();
    await expect(page.getByRole('button', { name: /^Title ↑/ })).toBeVisible();
  });
  const tPage = await time(async () => {
    await page.getByRole('button', { name: 'Next →' }).click();
    await expect(page.getByText(/^Page 2 of/)).toBeVisible();
  });
  console.log(`PERF search ${tSearch} ms · filter ${tFilter} ms · sort ${tSort} ms · page ${tPage} ms`);
  expect(tSearch).toBeLessThan(1500);
  expect(tFilter).toBeLessThan(1000);
  expect(tSort).toBeLessThan(1000);
  expect(tPage).toBeLessThan(1000);
});
