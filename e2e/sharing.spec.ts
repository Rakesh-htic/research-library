import { expect, test, type Page } from '@playwright/test';

// Two (fake) people on one fake Drive: the owner shares, a colleague adds it, edits, the owner sees who.
async function signInAs(page: Page, email: string) {
  await page.evaluate(e => localStorage.setItem('rl-fake-account', e), email);
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await expect(page.getByRole('heading', { name: 'Databases' })).toBeVisible();
}
async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
}
const settings = (page: Page) => page.locator('.side-nav').getByRole('link', { name: /^Settings/ }).click();

test('share a database: invite an editor, they add it, edit, and History shows who', async ({ page }) => {
  await page.goto('./');
  await signInAs(page, 'test.user@example.com');
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Group review');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');

  // share: full Drive access first, then invite
  await settings(page);
  const share = page.getByRole('region', { name: 'Sharing' });
  await share.getByRole('button', { name: 'Allow and share…' }).click();
  await share.getByLabel('Invite by email').fill('priya@example.org');
  await share.getByLabel('Role', { exact: true }).selectOption('writer');
  await share.getByRole('button', { name: 'Invite' }).click();
  await expect(share.getByRole('status')).toContainText('Shared with priya@example.org');
  await expect(share.getByRole('list', { name: 'People with access' })).toContainText('priya@example.org');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved');
  await page.goto('./#/');
  await signOut(page);

  // the colleague: nothing until they allow full Drive access, then "Shared with me"
  await signInAs(page, 'priya@example.org');
  await page.getByRole('button', { name: 'Find databases shared with me' }).click();
  const sw = page.getByRole('region', { name: 'Shared with me' });
  await expect(sw).toContainText('Group review');
  await expect(sw).toContainText('Editor');
  await sw.getByRole('button', { name: 'Add to my databases' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  // a sticky note is a simple, visible edit
  await page.getByRole('button', { name: '+ Sticky note' }).click();
  await page.getByLabel(/Sticky note text/).fill('Priya: check the force sensor papers');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10000 });
  await page.goto('./#/');
  await signOut(page);

  // the owner sees the change and who made it
  await signInAs(page, 'test.user@example.com');
  await page.getByRole('link', { name: /Group review/ }).click();
  await expect(page.getByText('Priya: check the force sensor papers')).toBeVisible({ timeout: 10000 });
  await page.locator('.side-nav').getByRole('link', { name: /^History/ }).click();
  await expect(page.locator('.hi-who.who-other').first()).toHaveText('priya');
});

test('a viewer can read but not change; "Remove from my list" keeps the owner’s data', async ({ page }) => {
  await page.goto('./');
  await signInAs(page, 'test.user@example.com');
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Read only for Sam');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await settings(page);
  const share = page.getByRole('region', { name: 'Sharing' });
  await share.getByRole('button', { name: 'Allow and share…' }).click();
  await share.getByLabel('Invite by email').fill('sam@example.org');
  await share.getByLabel('Role', { exact: true }).selectOption('reader');
  await share.getByRole('button', { name: 'Invite' }).click();
  await expect(share.getByRole('list', { name: 'People with access' })).toContainText('sam@example.org');
  await expect(share.getByLabel('Role of sam@example.org')).toHaveValue('reader');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved');
  await page.goto('./#/');
  await signOut(page);

  await signInAs(page, 'sam@example.org');
  await page.getByRole('button', { name: 'Find databases shared with me' }).click();
  const sw = page.getByRole('region', { name: 'Shared with me' });
  await expect(sw).toContainText('Viewer');
  await sw.getByRole('button', { name: 'Add to my databases' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await expect(page.getByText('View only: shared with you as a viewer.')).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Add paper' })).toBeDisabled();
  // leave: only off my list
  await page.goto('./#/');
  await page.getByRole('button', { name: 'Actions for Read only for Sam' }).click();
  await page.getByRole('menuitem', { name: 'Remove from my list…' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Click again to remove' }).click();
  await expect(page.getByRole('link', { name: /Read only for Sam/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Shared with me' })).toContainText('Read only for Sam'); // still offered
  await signOut(page);
  await signInAs(page, 'test.user@example.com');
  await page.getByRole('link', { name: /Read only for Sam/ }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
});

test('personal marks (2.7): each person keeps their own status; others show in Details', async ({ page }) => {
  await page.goto('./');
  await signInAs(page, 'test.user@example.com');
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Own marks');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  const title = (await page.locator('.ptable tbody tr').first().locator('.c-title a.ptitle').innerText()).trim();
  await page.locator('.side-nav').getByRole('link', { name: /^Layout/ }).click();
  await page.getByLabel(/Each person keeps their own marks/).check();
  await settings(page);
  const share = page.getByRole('region', { name: 'Sharing' });
  await share.getByRole('button', { name: 'Allow and share…' }).click();
  await share.getByLabel('Invite by email').fill('priya@example.org');
  await share.getByLabel('Role', { exact: true }).selectOption('writer');
  await share.getByRole('button', { name: 'Invite' }).click();
  await expect(share.getByRole('list', { name: 'People with access' })).toContainText('priya@example.org');
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await page.getByLabel(`Status of ${title}`).selectOption('read');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10000 });
  await page.goto('./#/');
  await signOut(page);

  await signInAs(page, 'priya@example.org');
  await page.getByRole('button', { name: 'Find databases shared with me' }).click();
  await page.getByRole('region', { name: 'Shared with me' }).getByRole('button', { name: 'Add to my databases' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await expect(page.getByLabel(`Status of ${title}`)).toHaveValue(''); // the owner's mark is theirs
  await page.getByLabel(`Status of ${title}`).selectOption('reading');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10000 });
  await page.goto('./#/');
  await signOut(page);

  await signInAs(page, 'test.user@example.com');
  await page.getByRole('link', { name: /Own marks/ }).click();
  await expect(page.getByLabel(`Status of ${title}`)).toHaveValue('read');
  await page.locator('.ptable tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('details').getByRole('group', { name: "Others' marks" })).toContainText('priya', { timeout: 10000 });
  await expect(page.getByTestId('details').getByRole('group', { name: "Others' marks" })).toContainText('Reading');
});
