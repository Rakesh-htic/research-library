import { expect, test, type Page } from '@playwright/test';

// The lookup APIs are mocked: no real network in tests.
const OA_WORK = {
  id: 'https://openalex.org/W111',
  doi: 'https://doi.org/10.5555/e2e.001',
  title: 'Energy tank admittance control for pHRI',
  publication_date: '2025-02-01',
  publication_year: 2025,
  type: 'article',
  primary_location: { source: { display_name: 'Sample Robotics Letters', type: 'journal' } },
  authorships: [{ author: { display_name: 'Ada Example' } }],
  abstract_inverted_index: { Tanks: [0], keep: [1], it: [2], passive: [3] },
};
const OA_TITLE = { ...OA_WORK, id: 'https://openalex.org/W222', doi: 'https://doi.org/10.5555/e2e.002', title: 'Variable impedance learning with stability guarantees', abstract_inverted_index: null };
const CR = { message: { DOI: '10.5555/e2e.003', title: ['A Crossref paper'], 'container-title': ['Example Conf'], type: 'proceedings-article', issued: { 'date-parts': [[2024, 5]] }, author: [{ given: 'C', family: 'Demo' }] } };

async function mockApis(page: Page) {
  await page.route('https://api.openalex.org/**', route => {
    const u = decodeURIComponent(route.request().url());
    if (u.includes('works/doi:10.5555/e2e.001')) return route.fulfill({ json: OA_WORK });
    if (u.includes('title.search:variable impedance learning')) return route.fulfill({ json: { results: [OA_TITLE] } });
    if (u.includes('works/doi:10.5555/e2e.003') && u.includes('abstract_inverted_index') && !u.includes('authorships')) return route.fulfill({ json: { id: 'x', abstract_inverted_index: { Fetched: [0], later: [1] } } });
    if (u.includes('works?')) return route.fulfill({ json: { results: [] } });
    return route.fulfill({ status: 404, json: { error: 'not found' } });
  });
  await page.route('https://api.crossref.org/**', route => (route.request().url().includes('10.5555/e2e.003') ? route.fulfill({ json: CR }) : route.fulfill({ status: 404, body: '' })));
  await page.route('https://api.datacite.org/**', route => route.fulfill({ status: 404, body: '' }));
}

async function openEmpty(page: Page) {
  await mockApis(page);
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Phase 6');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByText('No papers yet')).toBeVisible();
}
const input = (page: Page) => page.getByLabel(/one per line/);
const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');

test('find by DOI, title and Crossref fallback; type one in; add selected in one action', async ({ page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: '+ Add paper' }).click();
  await input(page).fill('https://doi.org/10.5555/e2e.001\nvariable impedance learning with stability guarantees\n10.5555/e2e.003');
  await input(page).press('Control+Enter');
  const cards = page.getByTestId('ap-card');
  await expect(cards).toHaveCount(3);
  await expect(page.getByText('Check the details, then Add selected.')).toBeVisible();
  await expect(cards.nth(0).locator('.pill-src')).toHaveText('OpenAlex');
  await expect(cards.nth(2).locator('.pill-src')).toHaveText('Crossref');
  await expect(cards.nth(0).getByLabel('Title')).toHaveValue('Energy tank admittance control for pHRI');
  // type one in
  await page.getByRole('button', { name: 'Type it in' }).click();
  await cards.nth(3).getByLabel('Title').fill('My own typed-in thesis');
  await cards.nth(3).getByLabel('Kind').selectOption('Thesis');
  await expect(page.getByText('4 of 4 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Add selected' }).click();
  await expect(page.getByText('Added 4 papers.')).toBeVisible();
  await page.getByRole('button', { name: 'Show added papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('4 shown');
  await expect(stat(page, 'in the list')).toHaveText('4');
  // one action in History; abstracts: from OpenAlex at once, and fetched later for the Crossref one
  await page.locator('.side-nav').getByRole('link', { name: /^History/ }).click();
  await expect(page.getByTestId('history').locator('.hi').filter({ hasText: 'Add 4 papers' })).toHaveCount(1);
  await page.getByLabel('Search papers').fill('abstract:passive');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await page.getByLabel('Search papers').fill('abstract:"fetched later"');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown', { timeout: 10_000 });
});

test('duplicates are flagged and unticked; added pill shows', async ({ page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: '+ Add paper' }).click();
  await input(page).fill('10.5555/e2e.001');
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: 'Add selected' }).click();
  await input(page).fill('10.5555/e2e.001');
  await page.getByRole('button', { name: 'Find' }).click();
  const card = page.getByTestId('ap-card');
  await expect(card).toContainText('Already in your list');
  await expect(card.getByRole('checkbox')).not.toBeChecked();
  await page.keyboard.press('Escape');
  // "added" lives in the paper's details now, not as a pill in the list
  await expect(page.locator('tbody tr .pill-added')).toHaveCount(0);
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('paper-info')).toContainText(/Added .* from /);
});

test('not found → fill it in yourself; offline message', async ({ page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: '+ Add paper' }).click();
  await input(page).fill('10.5555/nothing.here');
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByTestId('ap-card')).toContainText('Not found. Fill it in yourself.');
  await page.route('https://api.openalex.org/**', route => route.abort());
  await page.getByTestId('ap-card').getByRole('button', { name: 'Remove from results' }).click();
  await input(page).fill('10.5555/e2e.009');
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByText(/No connection: lookups need internet/)).toBeVisible();
});

test('settings: OpenAlex email is used; fetch missing abstracts', async ({ page }) => {
  await openEmpty(page);
  const seen: string[] = [];
  page.on('request', r => r.url().includes('api.openalex.org') && seen.push(r.url()));
  await page.locator('.side-nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel(/OpenAlex email/).fill('me@example.org');
  await page.getByLabel(/OpenAlex email/).blur();
  await page.getByRole('button', { name: '+ Add paper' }).click();
  await input(page).fill('10.5555/e2e.001');
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByTestId('ap-card')).toHaveCount(1);
  expect(seen.some(u => u.includes('mailto=me%40example.org'))).toBe(true);
  await page.keyboard.press('Escape');
  // a typed-in paper with a DOI and no abstract → bulk fetch
  await page.evaluate(async () => {
    const api = (window as unknown as { RLAPI: { library: { open(id: string): Promise<{ engine: { apply(o: unknown[]): void } }> } } }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    s.engine.apply([{ op: 'set', col: 'papers', id: 'DOI:10.5555~e2e.003', doc: { title: 'A Crossref paper', doi: '10.5555/e2e.003' } }]);
  });
  await page.getByRole('button', { name: /Fetch missing abstracts \(1\)/ }).click();
  await expect(page.getByText('1 / 1 checked · 1 found')).toBeVisible();
});
