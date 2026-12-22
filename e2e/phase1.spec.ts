import { expect, test, type Page } from '@playwright/test';

// Fake sign-in + in-memory Drive (build mode 'e2e'). window.RLAPI drives data changes until the UI for them lands.

async function signIn(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await expect(page.getByRole('heading', { name: 'Databases' })).toBeVisible();
}

async function createDb(page: Page, name: string) {
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Switch database' })).toContainText(name);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved');
}

/** Apply ops to the open database through the dev API and wait for the push. */
async function apply(page: Page, ops: unknown[], flush = true) {
  await page.evaluate(
    async ({ ops, flush }) => {
      const api = (window as unknown as { RLAPI: { library: { registry: { databases: { id: string }[] }; open(id: string): Promise<{ engine: { apply(o: unknown[]): void }; flush(): Promise<void> }> } } }).RLAPI;
      const id = location.hash.split('/')[2]!;
      const s = await api.library.open(id);
      s.engine.apply(ops);
      if (flush) await s.flush();
    },
    { ops, flush },
  );
}
const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');

test('sign in → create → edit → reload → data still there', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText('No databases yet.')).toBeVisible();
  await createDb(page, 'Admittance control');
  await apply(page, [
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'Paper one', kind: 'Journal' } },
    { op: 'set', col: 'notes', id: 'W1', doc: { text: 'Note with $M\\ddot x + Kx = F$', updated: '' } },
    { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 3 } },
  ]);
  await expect(stat(page, 'in the list')).toHaveText('1');
  await expect(stat(page, 'papers with my notes')).toHaveText('1');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Switch database' })).toContainText('Admittance control');
  await expect(stat(page, 'in the list')).toHaveText('1');
  await expect(stat(page, 'my tags')).toHaveText('1');

  await page.getByRole('link', { name: 'Home: all databases' }).click();
  await expect(page.locator('.db-card')).toContainText('1 papers · 1 notes');
});

test('undo / redo from the top bar and keyboard', async ({ page }) => {
  await signIn(page);
  await createDb(page, 'Undo test');
  await apply(page, [{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'RL', color: 0 } }], false);
  await expect(stat(page, 'my tags')).toHaveText('1');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(stat(page, 'my tags')).toHaveText('0');
  await page.keyboard.press('Control+Shift+Z');
  await expect(stat(page, 'my tags')).toHaveText('1');
});

test('offline edits wait, then sync', async ({ page }) => {
  await signIn(page);
  await createDb(page, 'Offline test');
  await page.evaluate(() => (window as unknown as { RLAPI: { setOffline(v: boolean): void } }).RLAPI.setOffline(true));
  await apply(page, [{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'offline tag', color: 1 } }]);
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'offline');
  await expect(page.getByTestId('sync')).toContainText('1 change waiting');
  // reload while offline: the change is kept on this device
  await page.reload();
  await page.evaluate(() => (window as unknown as { RLAPI: { setOffline(v: boolean): void } }).RLAPI.setOffline(false));
  await expect(stat(page, 'my tags')).toHaveText('1');
  // back online: the waiting change is pushed (debounced 2 s)
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(stat(page, 'my tags')).toHaveText('1');
});

test('home: rename, duplicate, archive, delete', async ({ page }) => {
  await signIn(page);
  await createDb(page, 'Alpha');
  await apply(page, [{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'kept', color: 2 } }]);
  await page.getByRole('link', { name: 'Home: all databases' }).click();

  await page.getByRole('button', { name: 'Actions for Alpha' }).click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Beta');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.locator('.db-name')).toHaveText(['Beta']);

  await page.getByRole('button', { name: 'Actions for Beta' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.locator('.db-name')).toContainText(['Beta (copy)']);

  await page.getByRole('button', { name: 'Actions for Beta (copy)' }).click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await expect(page.getByRole('button', { name: /Archived \(1\)/ })).toBeVisible();

  await page.getByRole('button', { name: 'Actions for Beta', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Click again to delete' }).click();
  await expect(page.getByText('No databases yet.')).toBeVisible();
});

test('new database can copy tags + columns from another', async ({ page }) => {
  await signIn(page);
  await createDb(page, 'Source');
  await apply(page, [
    { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 3 } },
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'Not copied' } },
  ]);
  await page.getByRole('link', { name: 'Home: all databases' }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Structure only');
  await page.getByText('Tags + columns from…').click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Switch database' })).toContainText('Structure only');
  await expect(stat(page, 'my tags')).toHaveText('1');
  await expect(stat(page, 'in the list')).toHaveText('0');
});

test('settings shows version and signs out', async ({ page }) => {
  await signIn(page);
  await createDb(page, 'Settings test');
  await page.getByRole('link', { name: 'App settings' }).click();
  await expect(page.getByTestId('app-version')).toContainText(/\d+\.\d+\.\d+/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
});
