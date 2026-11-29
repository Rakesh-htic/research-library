// @vitest-environment node
// Import / export: every importer + exporter, round-trips, merge policies. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import type { Collections } from '../../src/core/schemas';
import { planMerge, bundleCounts } from '../../src/io/merge';
import type { ImportFile, Importer } from '../../src/io/types';
import { IMPORTERS, detectFormat } from '../../src/importers';
import { EXPORTERS } from '../../src/exporters';
import { guessMapping } from '../../src/importers/csv-1';
import { unzipSync, strFromU8 } from 'fflate';

const imp = (id: string) => IMPORTERS.find(i => i.id === id)!;
const exp = (id: string) => EXPORTERS.find(i => i.id === id)!;
const file = (path: string, body: string | Uint8Array, type = ''): ImportFile => {
  const blob = new Blob([body], { type });
  return { path, name: path.split('/').pop()!, size: blob.size, blob };
};
async function parse(i: Importer, files: ImportFile[], mapping?: Record<string, string>) {
  const warnings: string[] = [];
  const r = await i.parse(files, { warn: w => warnings.push(w), ...(mapping ? { mapping } : {}) });
  return { ...r, warnings };
}
/** Apply a bundle to an engine (like the wizard, minus PDF upload). */
function applyBundle(target: Engine, b: Awaited<ReturnType<typeof parse>>['bundle'], policy: 'mine' | 'theirs' | 'both' = 'mine') {
  const plan = planMerge(target.collections, b, policy);
  if (plan.ops.length) target.apply(plan.ops, { by: 'import', label: 'Import' });
  return plan;
}

// ---------- a synthetic desktop library folder ----------
const ROW = (pid: string, title: string, ref: string, auto: number[] = []) => [pid, '2025-03-01', title, 'Sample Letters', 'Journal', ref, 'https://doi.org/' + ref, auto];
const DESKTOP = {
  schema: 'research-library',
  version: 1,
  lastSeq: 3,
  collections: {
    papers: {
      W1: { row: ROW('W1', 'Energy tank admittance control', '10.5555/a', [0, 3]) },
      'S2:abc': { row: ROW('S2:abc', 'Impedance learning for contact', '10.5555/b') },
      W3: { row: ['W3', '2024', 'An arXiv preprint', 'arXiv (Cornell University)', 'Preprint', '10.48550/arxiv.2401.00001', '', []] },
    },
    added: {
      W9: { row: ['W9', '2015-08-01', 'Added by me paper', 'Conf X', 'Conference', '10.5555/z', 'https://doi.org/10.5555/z'], authors: ['A. Example'], src: 'OpenAlex', added: '2026-11-01T12:00:00Z', title: 'Added by me paper', ref: '10.5555/z' },
      'M:x1': { row: ['M:x1', '', 'Typed in thing', '', 'Other', 'M:x1', ''], authors: [], src: 'Typed in', added: '2026-11-02T12:00:00Z' },
    },
    excluded: { 'S2:abc': { title: 'Impedance learning for contact', date: '2025-03-01', ref: '10.5555/b' } },
    papertags: { W1: { tags: ['t1', 't2'], title: 'x', ref: 'y' } },
    tagdefs: { t1: { name: 'RL', color: 0 }, t2: { name: 'pHRI', color: 3 } },
    notes: { W1: { text: 'Note with $M\\ddot x + Kx = F$ and {red|colour}', title: 'x', ref: 'y', updated: '2026-11-01' } },
    coldefs: {
      c1: { name: 'Problem addressed', type: 'text', options: [], fields: [], order: 1, hidden: false },
      c2: { name: 'Robot', type: 'choice', options: ['UR5e', 'Franka'], fields: [], order: 2, hidden: false },
      c3: { name: 'Hardware used', type: 'template', options: [], fields: [{ id: 'f1', label: 'F/T sensor', type: 'text', options: [] }, { id: 'f2', label: 'Loop (Hz)', type: 'number', options: [] }], order: 3, hidden: false },
      c4: { name: 'To Read Again', type: 'yesno', options: [], fields: [], order: 5, hidden: false },
    },
    colvals: { W1: { vals: { c1: 'text $x$', c2: 'UR5e', c3: { f1: 'ATI', f2: 1000 }, c4: 'yes' }, title: 'x', ref: 'y' } },
    files: { W1: { path: 'papers/2025_Energy_tank.pdf', sha256: 'abc123', size: 7, orig: 'o.pdf', added: '2026-11-02T00:00:00Z', title: 'Energy tank admittance control' } },
  },
};
const EVENTS = [
  { seq: 1, t: '2026-11-02T09:44:47Z', act: 'a1', by: 'user', op: 'set', col: 'coldefs', id: 'c4', before: null, after: { name: 'To Read Again' } },
  { seq: 2, t: '2026-11-02T09:46:31Z', act: 'a2', by: 'user', op: 'set', col: 'added', id: 'W9', before: null, after: { row: ['W9'] } },
  { seq: 3, t: '2026-11-02T09:47:00Z', act: 'a3', by: 'user', op: 'file', kind: 'copy', from: '/x.pdf', to: 'papers/2025_Energy_tank.pdf' },
]
  .map(e => JSON.stringify(e))
  .join('\n');
const desktopFolder = (withPdf = true) => [
  file('interaction-window/library.json', JSON.stringify(DESKTOP)),
  file('interaction-window/.history/events.jsonl', EVENTS + '\n'),
  ...(withPdf ? [file('interaction-window/papers/2025_Energy_tank.pdf', '%PDF-1', 'application/pdf')] : []),
  file('interaction-window/README.md', '# readme'),
];

describe('research-library-1 (desktop folder)', () => {
  it('is detected and maps every collection', async () => {
    expect((await detectFormat(desktopFolder()))[0]?.importer.id).toBe('research-library-1');
    const { bundle, blobs, warnings } = await parse(imp('research-library-1'), desktopFolder());
    expect(warnings).toEqual([]);
    expect(bundleCounts(bundle)).toEqual({ papers: 5, excluded: 1, tags: 2, tagged: 1, notes: 1, columns: 4, colvals: 1, annotations: 0, pdfs: 1, history: 3 });
    const P = bundle.collections.papers!;
    expect(P.W1).toMatchObject({ doi: '10.5555/a', openalexId: 'W1', origin: 'seed', autoTags: [0, 3], year: 2025 });
    expect(P['S2:abc']).toMatchObject({ s2Id: 'abc', origin: 'seed' });
    expect(P.W3).toMatchObject({ arxiv: '2401.00001', kind: 'Preprint' });
    expect(P.W9).toMatchObject({ origin: 'lookup', source: 'OpenAlex', authors: ['A. Example'], addedAt: '2026-11-01T12:00:00Z' });
    expect(P['M:x1']).toMatchObject({ origin: 'manual' });
    expect(bundle.collections.autotagdefs!['3']).toEqual({ name: 'pHRI' });
    expect(bundle.collections.papertags!.W1).toEqual({ tags: ['t1', 't2'] });
    expect(bundle.files).toEqual([{ pid: 'W1', name: '2025_Energy_tank.pdf', sha256: 'abc123', size: 7, ref: 'interaction-window/papers/2025_Energy_tank.pdf' }]);
    expect(blobs?.size).toBe(1);
    expect(bundle.history?.[2]).toMatchObject({ op: 'file', kind: 'copy', to: 'papers/2025_Energy_tank.pdf' });
  });
  it('into a new database: exact data, PDFs planned, history kept read-only; idempotent', async () => {
    const { bundle } = await parse(imp('research-library-1'), desktopFolder());
    const e = new Engine();
    const plan = applyBundle(e, bundle);
    expect(plan.stats).toMatchObject({ papersNew: 5, tags: 3, notes: 1, columns: 4, colvals: 1, excluded: 0, pdfs: 1, history: 3 });
    // the old "Not required" tick arrives as a tag
    const nr = Object.entries(e.collections.tagdefs!).find(([, d]) => d.name === 'Not required')![0];
    expect(e.get('papertags', 'S2:abc')).toEqual({ tags: [nr] });
    expect(e.collections.excluded ?? {}).toEqual({});
    expect(plan.pdfs[0]).toMatchObject({ pid: 'W1', ref: 'interaction-window/papers/2025_Energy_tank.pdf' });
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'Note with $M\\ddot x + Kx = F$ and {red|colour}' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { c1: 'text $x$', c2: 'UR5e', c3: { f1: 'ATI', f2: 1000 }, c4: 'yes' } });
    expect((e.get('imported', 'history')!.sources as { events: unknown[] }[])[0]!.events).toHaveLength(3);
    // the wizard uploads the PDF and records files/W1; then importing again adds nothing new
    e.apply([{ op: 'set', col: 'files', id: 'W1', doc: { driveId: 'd1', path: 'pdfs/2025_Energy_tank.pdf', sha256: 'abc123', size: 7 } }], { label: 'pdf' });
    const again = planMerge(e.collections, bundle, 'mine');
    expect(again.stats).toMatchObject({ papersNew: 0, papersMatched: 5, tags: 0, notes: 0, columns: 0, colvals: 0, pdfs: 0 });
  });
  it('warns when a PDF or the history is missing', async () => {
    const { warnings } = await parse(imp('research-library-1'), [desktopFolder(false)[0]!]);
    expect(warnings.join(' ')).toMatch(/PDF not found.*history is not imported/);
  });
});

describe('icl-backup-1', () => {
  it('parses the offline backup and merges into a database that has the papers', async () => {
    const backup = { format: 'icl-backup-1', exported: '2026-11-01', out: ['S2:abc'], ptags: [['W1', ['tX']]], tdefs: [['tX', { name: 'pHRI', color: 5 }]], notes: [['W1', 'backup note']], cdefs: [['c2', { name: 'Robot', type: 'choice', options: ['Kinova'] }]], cvals: [['W1', { c2: 'Kinova' }]], added: [['W9', DESKTOP.collections.added.W9]] };
    const files = [file('backup.json', JSON.stringify(backup))];
    expect((await detectFormat(files))[0]?.importer.id).toBe('icl-backup-1');
    const { bundle, warnings } = await parse(imp('icl-backup-1'), files);
    expect(warnings[0]).toMatch(/not in this backup/);
    const e = new Engine();
    applyBundle(e, (await parse(imp('research-library-1'), desktopFolder())).bundle);
    const plan = applyBundle(e, bundle, 'both');
    expect(plan.stats.papersMatched).toBe(1);
    expect(e.get('papertags', 'W1')).toEqual({ tags: ['t1', 't2'] }); // "pHRI" matched by name
    expect(String(e.get('notes', 'W1')!.text)).toMatch(/colour\}\n\n---\n\nbackup note$/);
    expect((e.get('coldefs', 'c2')!.options as string[]).sort()).toEqual(['Franka', 'Kinova', 'UR5e']);
  });
});

// ---------- a database to export ----------
function sampleDb(): Engine {
  const e = new Engine();
  e.apply([
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'Energy tank, admittance & "control"', date: '2025-03-01', year: 2025, venue: 'Sample Letters', kind: 'Journal', doi: '10.5555/a', openalexId: 'W1', link: 'https://doi.org/10.5555/a', authors: ['Ada Example', 'Ben Sample'], abstract: 'We study\npassivity.', autoTags: [0], origin: 'seed' } },
    { op: 'set', col: 'papers', id: 'DOI:10.48550~arxiv.2401.00001', doc: { title: 'A preprint on compliance', date: '2024-01-05', year: 2024, venue: 'arXiv', kind: 'Preprint', doi: '10.48550/arxiv.2401.00001', arxiv: '2401.00001', link: 'https://doi.org/10.48550/arxiv.2401.00001', authors: ['Cleo Demo'], origin: 'lookup' } },
    { op: 'set', col: 'papers', id: 'M:abc', doc: { title: 'Typed in thesis', date: '2023', year: 2023, venue: 'Some University', kind: 'Thesis', authors: [], origin: 'manual' } },
    { op: 'set', col: 'autotagdefs', id: '0', doc: { name: 'dual-arm' } },
    { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 3 } },
    { op: 'set', col: 'papertags', id: 'W1', doc: { tags: ['t1'] } },
    { op: 'set', col: 'notes', id: 'W1', doc: { text: 'Line 1, with comma\n$$\\dot V \\le 0$$\n- [ ] todo "quoted"', updated: '2026-01-01' } },
    { op: 'set', col: 'tagdefs', id: 't2', doc: { name: 'Not required', color: 7 } },
    { op: 'set', col: 'papertags', id: 'M:abc', doc: { tags: ['t2'] } },
    { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'Control law', type: 'text', order: 1 } },
    { op: 'set', col: 'coldefs', id: 'c2', doc: { name: 'Paper card', type: 'template', order: 2, fields: [{ id: 'f1', label: 'Hardware', type: 'text', options: [] }] } },
    { op: 'set', col: 'colvals', id: 'W1', doc: { vals: { c1: '$\\tau = J^T F$', c2: { f1: 'UR5e, ATI' } } } },
  ]);
  return e;
}
const ALL = (e: Engine) => Object.keys(e.collections.papers ?? {});
const strip = (c: Collections) => {
  const out: Collections = JSON.parse(JSON.stringify(c));
  delete out.imported;
  for (const p of Object.values(out.papers ?? {})) delete p.addedAt;
  return out;
};

describe('round trips (export → import gives the same data)', () => {
  it('rl-interchange JSON: identical collections', async () => {
    const src = sampleDb();
    const { blob, filename } = await exp('rl-interchange').run(src.collections, { name: 'My db', pids: ALL(src) });
    expect(filename).toMatch(/^My_db-\d{4}-\d\d-\d\d\.rl\.json$/);
    const files = [file(filename, new Uint8Array(await blob.arrayBuffer()))];
    expect((await detectFormat(files))[0]?.importer.id).toBe('rl-interchange-1');
    const dst = new Engine();
    applyBundle(dst, (await parse(imp('rl-interchange-1'), files)).bundle);
    expect(strip(dst.collections)).toEqual(strip(src.collections));
  });
  it('rl-interchange zip with PDFs', async () => {
    const src = sampleDb();
    src.apply([{ op: 'set', col: 'files', id: 'W1', doc: { driveId: 'drive1', path: 'pdfs/2025_E.pdf', sha256: 'h', size: 3 } }]);
    const { blob, filename } = await exp('rl-interchange').run(src.collections, { name: 'Z', pids: ALL(src), withPdfs: true, download: async () => new Blob(['PDF']) });
    expect(filename).toMatch(/\.rl\.zip$/);
    const z = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(z).sort()).toEqual(['bundle.json', 'papers.csv', 'pdfs/2025_E.pdf']);
    expect(strFromU8(z['papers.csv']!)).toContain('Sample Letters');
    const { bundle, blobs } = await parse(imp('rl-interchange-1'), [file(filename, new Uint8Array(await blob.arrayBuffer()))]);
    expect(await blobs!.get('pdfs/2025_E.pdf')!.text()).toBe('PDF');
    const plan = planMerge(new Engine().collections, bundle);
    expect(plan.pdfs).toEqual([{ ref: 'pdfs/2025_E.pdf', pid: 'W1', file: { pid: 'W1', name: '2025_E.pdf', sha256: 'h', size: 3, ref: 'pdfs/2025_E.pdf' } }]);
  });
  it('rl-interchange folder (Save to folder) imports back as a folder', async () => {
    const src = sampleDb();
    src.apply([{ op: 'set', col: 'files', id: 'W1', doc: { driveId: 'drive1', path: 'pdfs/2025_E.pdf', sha256: 'h', size: 3 } }]);
    const out = await exp('rl-interchange').folder!(src.collections, { name: 'My db', pids: ALL(src), withPdfs: true, download: async () => new Blob(['PDF']) });
    expect(out.name).toMatch(/^My_db-\d{4}-\d\d-\d\d$/);
    expect(Object.keys(out.files).sort()).toEqual(['bundle.json', 'papers.csv', 'pdfs/2025_E.pdf']);
    const files = Object.entries(out.files).map(([p, d]) => file(`${out.name}/${p}`, d));
    expect((await detectFormat(files))[0]?.importer.id).toBe('rl-interchange-1');
    const { bundle, blobs } = await parse(imp('rl-interchange-1'), files);
    expect(await blobs!.get('pdfs/2025_E.pdf')!.text()).toBe('PDF');
    const dst = new Engine();
    applyBundle(dst, bundle);
    const want = strip(src.collections);
    delete want.files; // files come back when the PDFs upload (wizard)
    expect(strip(dst.collections)).toEqual(want);
  });
  it('CSV: papers, tags, auto tags, notes, column + template values', async () => {
    const src = sampleDb();
    const { blob } = await exp('csv').run(src.collections, { name: 'x', pids: ALL(src) });
    const text = await blob.text();
    const files = [file('x.csv', text)];
    expect((await detectFormat(files))[0]?.importer.id).toBe('csv-1');
    const head = text.replace(/^\uFEFF/, '').split('\n', 1)[0]!.split(',');
    const map = guessMapping(head);
    expect(map['Paper card › Hardware']).toBe('tpl:Paper card › Hardware');
    const dst = new Engine();
    applyBundle(dst, (await parse(imp('csv-1'), files, map)).bundle);
    for (const pid of ALL(src)) {
      const a = src.collections.papers![pid]!;
      const b = dst.collections.papers![pid]!;
      for (const k of ['title', 'date', 'venue', 'kind', 'doi', 'arxiv', 'authors', 'abstract', 'autoTags']) expect([pid, k, b[k] ?? '']).toEqual([pid, k, a[k] ?? (k === 'authors' || k === 'autoTags' ? [] : '')]);
    }
    expect(dst.get('notes', 'W1')!.text).toBe(src.get('notes', 'W1')!.text);
    expect(Object.values(dst.collections.tagdefs!).map(t => t.name)).toEqual(['pHRI', 'Not required']);
    expect(dst.collections.excluded).toBeUndefined();
    const cols = Object.values(dst.collections.coldefs!).map(d => [d.name, d.type]);
    expect(cols).toEqual([
      ['Control law', 'text'],
      ['Paper card', 'template'],
    ]);
    const vals = dst.collections.colvals!.W1!.vals as Record<string, unknown>;
    expect(Object.values(vals)).toContainEqual('$\\tau = J^T F$');
    expect(JSON.stringify(vals)).toContain('UR5e, ATI');
  });
  it('BibTeX: metadata, authors, arXiv, abstract, keywords → tags; ids kept', async () => {
    const src = sampleDb();
    const { blob } = await exp('bibtex').run(src.collections, { name: 'x', pids: ALL(src) });
    const text = await blob.text();
    expect(text).toContain('@article{example2025energy,');
    expect(text).toContain('title = {Energy tank, admittance \\& "control"}');
    const files = [file('x.bib', text)];
    expect((await detectFormat(files))[0]?.importer.id).toBe('bibtex-1');
    const dst = new Engine();
    applyBundle(dst, (await parse(imp('bibtex-1'), files)).bundle);
    for (const pid of ALL(src)) {
      const a = src.collections.papers![pid]!;
      const b = dst.collections.papers![pid]!;
      expect(b).toBeDefined();
      for (const k of ['title', 'date', 'venue', 'kind', 'doi', 'arxiv', 'authors']) expect([pid, k, b[k] ?? '']).toEqual([pid, k, a[k] ?? (k === 'authors' ? [] : '')]);
    }
    expect(dst.collections.papers!.W1!.abstract).toBe('We study passivity.');
    expect(dst.get('papertags', 'W1')).toBeTruthy();
  });
  it('RIS: metadata and keywords; ids kept', async () => {
    const src = sampleDb();
    const { blob } = await exp('ris').run(src.collections, { name: 'x', pids: ALL(src) });
    const files = [file('x.ris', await blob.text())];
    expect((await detectFormat(files))[0]?.importer.id).toBe('ris-1');
    const dst = new Engine();
    applyBundle(dst, (await parse(imp('ris-1'), files)).bundle);
    for (const pid of ALL(src)) {
      const a = src.collections.papers![pid]!;
      const b = dst.collections.papers![pid]!;
      for (const k of ['title', 'date', 'venue', 'kind', 'doi', 'authors']) expect([pid, k, b[k] ?? '']).toEqual([pid, k, a[k] ?? (k === 'authors' ? [] : '')]);
    }
  });
  it('Markdown zip: one file per paper with notes, columns and highlights', async () => {
    const src = sampleDb();
    src.apply([{ op: 'set', col: 'annotations', id: 'a1', doc: { pid: 'W1', page: 2, rects: [[0, 0, 1, 1]], quote: 'tank energy', color: 'green', comment: 'key' } }]);
    const { blob } = await exp('markdown').run(src.collections, { name: 'x', pids: ['W1'] });
    const z = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const md = strFromU8(z[Object.keys(z).find(k => k.startsWith('papers/'))!]!);
    expect(md).toContain('# Energy tank, admittance & "control"');
    expect(md).toContain('## My notes');
    expect(md).toContain('$$\\dot V \\le 0$$');
    expect(md).toContain('### Paper card');
    expect(md).toContain('- **p. 2** (green) > tank energy');
    expect(strFromU8(z['README.md']!)).toContain('papers/2025_Energy_tank_admittance_control.md');
  });
});

describe('dedupe does not merge different papers', () => {
  it('titles that differ only by a number stay separate; inside one import only ids match', async () => {
    const e = new Engine();
    const b = { schema: 'rl-interchange' as const, version: 1, exportedAt: '', app: 't', database: { name: 'x', settings: {} }, files: [], collections: { papers: { A: { title: 'Admittance control part 1 of the series' }, B: { title: 'Admittance control part 2 of the series' }, C: { title: 'Admittance control part 1 of the series' } } } };
    expect(planMerge(e.collections, b).stats).toMatchObject({ papersNew: 3, papersMatched: 0 });
    e.apply(planMerge(e.collections, b).ops);
    const again = { ...b, collections: { papers: { Z: { title: 'Admittance control part 2 of the series' } } } };
    expect(planMerge(e.collections, again).idMap.Z).toBe('B'); // vs the database, the title does match
  });
});

describe('merge policies + dedupe', () => {
  const other = () => {
    const e = new Engine();
    e.apply([
      { op: 'set', col: 'papers', id: 'W99', doc: { title: 'Energy tank, admittance & "control"', doi: '10.5555/A', venue: 'Other venue', abstract: 'theirs' } },
      { op: 'set', col: 'notes', id: 'W99', doc: { text: 'their note' } },
      { op: 'set', col: 'tagdefs', id: 'tz', doc: { name: 'PHRI', color: 1 } },
      { op: 'set', col: 'papertags', id: 'W99', doc: { tags: ['tz'] } },
    ]);
    return e;
  };
  const bundleOf = async (e: Engine) => (await parse(imp('rl-interchange-1'), [file('b.json', await (await exp('rl-interchange').run(e.collections, { name: 'b', pids: ALL(e) })).blob.text())])).bundle;
  it('matches by DOI (case-insensitive); tags by name', async () => {
    const t = sampleDb();
    const plan = applyBundle(t, await bundleOf(other()), 'mine');
    expect(plan.idMap.W99).toBe('W1');
    expect(plan.stats.papersNew).toBe(0);
    expect(t.get('notes', 'W1')!.text).toMatch(/^Line 1/);
    expect(t.get('papertags', 'W1')).toEqual({ tags: ['t1'] });
    expect(t.get('papers', 'W1')!.venue).toBe('Sample Letters');
  });
  it('theirs replaces; both appends notes and fills empty fields', async () => {
    const a = sampleDb();
    applyBundle(a, await bundleOf(other()), 'theirs');
    expect(a.get('notes', 'W1')!.text).toBe('their note');
    expect(a.get('papers', 'W1')!.venue).toBe('Other venue');
    const b = sampleDb();
    applyBundle(b, await bundleOf(other()), 'both');
    expect(String(b.get('notes', 'W1')!.text)).toMatch(/todo "quoted"\n\n---\n\ntheir note$/);
    expect(b.get('papers', 'W1')!.venue).toBe('Sample Letters');
  });
  it('the whole import is one undoable action', async () => {
    const t = sampleDb();
    const before = JSON.stringify(t.collections);
    applyBundle(t, await bundleOf(other()), 'theirs');
    t.undo();
    expect(JSON.stringify(t.collections)).toBe(before);
  });
});
