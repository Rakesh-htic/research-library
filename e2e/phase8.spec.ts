import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { paperPdf } from '../tests/fixtures/makePdf';

// SYNTHETIC desktop library folder on disk (no real data).
function makeDesktopFolder(dir: string) {
  const row = (pid: string, title: string, doi: string, auto: number[] = []) => [pid, '2025-02-01', title, 'Sample Letters', 'Journal', doi, 'https://doi.org/' + doi, auto];
  const papers: Record<string, unknown> = {};
  for (let i = 1; i <= 6; i++) papers['W' + i] = { row: row('W' + i, `Synthetic paper number ${i} on admittance`, `10.5555/syn.${i}`, i === 1 ? [3] : []) };
  const lib = {
    schema: 'research-library',
    version: 1,
    lastSeq: 2,
    collections: {
      papers,
      added: { W100: { row: ['W100', '2015', 'An added synthetic paper', 'Conf', 'Conference', '10.5555/syn.100', ''], authors: ['A. Example'], src: 'OpenAlex', added: '2026-11-01T00:00:00Z' } },
      excluded: { W6: { title: 'Synthetic paper number 6 on admittance', date: '2025-02-01', ref: '10.5555/syn.6' } },
      papertags: { W1: { tags: ['t1'] }, W2: { tags: ['t1', 't2'] } },
      tagdefs: { t1: { name: 'pHRI', color: 3 }, t2: { name: 'RL', color: 0 } },
      notes: { W1: { text: 'Synthetic note with $K_d$ and {red|colour}', updated: '' } },
      coldefs: { c1: { name: 'Robot', type: 'choice', options: ['UR5e'], fields: [], order: 1, hidden: false } },
      colvals: { W1: { vals: { c1: 'UR5e' } } },
      files: { W1: { path: 'papers/2025_Synthetic.pdf', sha256: '', size: 0, orig: 'x.pdf', added: '', title: '' } },
    },
  };
  mkdirSync(join(dir, 'papers'), { recursive: true });
  mkdirSync(join(dir, '.history'), { recursive: true });
  writeFileSync(join(dir, 'library.json'), JSON.stringify(lib));
  writeFileSync(join(dir, '.history', 'events.jsonl'), [{ seq: 1, t: '2026-11-02T09:00:00Z', act: 'a1', by: 'user', op: 'set', col: 'tagdefs', id: 't1', before: null, after: { name: 'pHRI', color: 3 } }, { seq: 2, t: '2026-11-02T09:01:00Z', act: 'a2', by: 'user', op: 'set', col: 'notes', id: 'W1', before: null, after: { text: 'x' } }].map(e => JSON.stringify(e)).join('\n') + '\n');
  writeFileSync(join(dir, 'papers', '2025_Synthetic.pdf'), paperPdf({ title: 'Synthetic paper number 1 on admittance', doi: '10.5555/syn.1' }));
}

async function signIn(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await expect(page.getByRole('heading', { name: 'Databases' })).toBeVisible();
}
const stat = (page: Page, label: string) => page.locator('.stat', { hasText: label }).locator('b');
const wizard = (page: Page) => page.getByTestId('import-wizard');

test('desktop library folder → new database: counts, PDF, tags, notes, columns, imported history', async ({ page }, info) => {
  const dir = info.outputPath('interaction-window');
  makeDesktopFolder(dir);
  await signIn(page);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await wizard(page).getByLabel('Choose a folder to import').setInputFiles(dir);
  await expect(wizard(page).getByLabel('Format')).toHaveValue('research-library-1');
  await wizard(page).getByRole('button', { name: 'Next' }).click();
  const counts = page.getByTestId('import-counts');
  await expect(counts).toContainText('Papers7');
  await expect(counts).toContainText('PDFs1');
  await expect(counts).toContainText('History events2');
  await wizard(page).getByLabel('New database name').fill('Desktop import');
  await wizard(page).getByRole('button', { name: 'Check duplicates' }).click();
  await expect(page.getByTestId('import-preview')).toContainText('7 new papers, 0 already there');
  await wizard(page).getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByTestId('import-result')).toContainText('7 new papers', { timeout: 15_000 });
  await expect(page.getByTestId('import-result')).toContainText('1 PDFs');
  await page.getByRole('button', { name: 'Open database' }).click();
  await expect(stat(page, 'in the list')).toHaveText('7');
  await expect(stat(page, 'my tags')).toHaveText('3'); // + "Not required" (the old tick)
  await page.locator('.fgroup[data-group="tags"]').getByRole('button', { name: 'Not required' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await page.getByRole('button', { name: /Clear filters/ }).click();
  await expect(stat(page, 'papers with my notes')).toHaveText('1');
  await expect(stat(page, 'my columns')).toHaveText('1');
  await page.getByLabel('Search papers').fill('has:pdf');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  await expect(page.locator('tbody tr').first().locator('.c-notes .c-red')).toHaveText('colour');
  await page.getByLabel('Search papers').fill('is:added');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
  // one undoable action + imported history
  await page.locator('.side-nav').getByRole('link', { name: /^History/ }).click();
  await expect(page.getByTestId('history').locator('.hi').filter({ hasText: 'import' })).toHaveCount(1);
  await page.getByText(/Imported history \(2 changes, read-only\)/).click();
  await expect(page.getByTestId('imported-history')).toContainText('Created tag “pHRI”');
});

test('CSV with column mapping, merged into an existing database (keep both)', async ({ page }, info) => {
  await signIn(page);
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Target');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  const doi = (await page.locator('tbody tr').first().locator('.c-ref').innerText()).trim();
  const csv = info.outputPath('papers.csv');
  writeFileSync(csv, `Title,Year,DOI,Notes from CSV,Robot model,Keywords\n"Some title, with comma",2024,${doi},"csv note, line",UR5e,pHRI;new tag\nA brand new CSV paper,2023,,,Kinova,\n`);
  await page.locator('.side-nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Import into this database…' }).click();
  await wizard(page).getByLabel('Choose files to import').setInputFiles(csv);
  await expect(wizard(page).getByLabel('Format')).toHaveValue('csv-1');
  await wizard(page).getByRole('button', { name: 'Next' }).click();
  await wizard(page).getByLabel('Map Notes from CSV').selectOption('notes');
  await wizard(page).getByLabel('Map Keywords').selectOption('tags');
  await wizard(page).getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('import-counts')).toContainText('Papers2');
  await wizard(page).getByText('Keep both (append notes)').click();
  await wizard(page).getByRole('button', { name: 'Check duplicates' }).click();
  await expect(page.getByTestId('import-preview')).toContainText('1 new papers, 1 already there');
  await wizard(page).getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByTestId('import-result')).toContainText('1 new papers, 1 matched');
  await page.keyboard.press('Escape');
  await expect(stat(page, 'in the list')).toHaveText('51');
  await expect(stat(page, 'my columns')).toHaveText('1');
  await page.locator('.side-nav').getByRole('link', { name: /^All papers/ }).click();
  await page.getByLabel('Search papers').fill('note:"csv note" col:"Robot model"=ur5e tag:"new tag"');
  await expect(page.getByTestId('shown-count')).toHaveText('1 shown');
});

test('export BibTeX + full backup, re-import the backup as a new database', async ({ page }, info) => {
  await signIn(page);
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Exp');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await page.locator('tbody tr').first().getByRole('button', { name: /^Delete: / }).click();
  await expect(stat(page, 'in the list')).toHaveText('49');
  await page.locator('.side-nav').getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Export format').selectOption('bibtex');
  const d1 = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const bib = readFileSync(await (await d1).path()!, 'utf8');
  expect(bib.match(/^@\w+\{/gm)?.length).toBe(49);
  await page.getByLabel('Export format').selectOption('rl-interchange');
  const d2 = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dl = await d2;
  const saved = info.outputPath(dl.suggestedFilename());
  await dl.saveAs(saved);
  expect(dl.suggestedFilename()).toMatch(/^Exp-\d{4}-\d\d-\d\d\.rl\.json$/);
  // re-import as a new database
  await page.getByRole('link', { name: 'Home: all databases' }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await wizard(page).getByLabel('Choose files to import').setInputFiles(saved);
  await expect(wizard(page).getByLabel('Format')).toHaveValue('rl-interchange-1');
  await wizard(page).getByRole('button', { name: 'Next' }).click();
  await wizard(page).getByLabel('New database name').fill('Exp copy');
  await wizard(page).getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: 'Open database' }).click();
  await expect(stat(page, 'in the list')).toHaveText('49');
});
