import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import {
  addCandidatesOps,
  blankCandidate,
  candidateToPaper,
  dupOf,
  fromCR,
  fromDC,
  fromOA,
  invertedToText,
  makeLookup,
  paperIndex,
  parse,
  sim,
  stripJats,
  type Fetcher,
} from '../../src/modules/add_paper/lookup';

// synthetic API answers (shapes as the real APIs return them)
const OA_WORK = {
  id: 'https://openalex.org/W123456789',
  doi: 'https://doi.org/10.5555/Test.001',
  title: 'Energy tank based admittance control',
  publication_date: '2025-03-04',
  publication_year: 2025,
  type: 'article',
  primary_location: { source: { display_name: 'Sample Robotics Letters', type: 'journal' } },
  authorships: [{ author: { display_name: 'Ada Example' } }, { author: { display_name: 'Ben Sample' } }],
  abstract_inverted_index: { We: [0], study: [1], passivity: [2, 5], of: [3], tanks: [4] },
};
const CR = {
  message: {
    DOI: '10.5555/CR.002',
    title: ['A Crossref only paper'],
    'container-title': ['Proc. Example Conference'],
    type: 'proceedings-article',
    'published-print': { 'date-parts': [[2024, 7, 2]] },
    author: [{ given: 'Cleo', family: 'Demo' }],
    abstract: '<jats:title>Abstract</jats:title><jats:p>Impedance &amp; admittance <jats:italic>control</jats:italic>.</jats:p>',
  },
};
const DC = {
  data: {
    id: '10.48550/arxiv.2501.01234',
    attributes: {
      doi: '10.48550/ARXIV.2501.01234',
      titles: [{ title: 'An arXiv preprint on compliance' }],
      publisher: 'arXiv',
      types: { resourceTypeGeneral: 'Preprint' },
      dates: [{ date: '2025-01-05', dateType: 'Submitted' }],
      creators: [{ name: 'Dee Placeholder' }],
      descriptions: [{ descriptionType: 'Abstract', description: 'We  propose  a thing.' }],
    },
  },
};

function fakeFetch(routes: Record<string, unknown>): Fetcher & { calls: string[] } {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    for (const [k, v] of Object.entries(routes)) if (url.includes(k)) return v;
    return null; // 404
  }) as Fetcher & { calls: string[] };
  f.calls = calls;
  return f;
}

describe('parse (desktop rules)', () => {
  it('DOIs, arXiv ids and links, OpenAlex ids, titles', () => {
    expect(parse('https://doi.org/10.1109/LRA.2026.123.')).toEqual({ k: 'doi', v: '10.1109/lra.2026.123' });
    expect(parse('arXiv:2501.01234v2')).toEqual({ k: 'doi', v: '10.48550/arxiv.2501.01234' });
    expect(parse('https://arxiv.org/pdf/2501.01234')).toEqual({ k: 'doi', v: '10.48550/arxiv.2501.01234' });
    expect(parse('https://openalex.org/W4391135276')).toEqual({ k: 'oa', v: 'W4391135276' });
    expect(parse('w4391135276')).toEqual({ k: 'oa', v: 'W4391135276' });
    expect(parse('  Energy   tank  admittance ')).toEqual({ k: 'title', v: 'Energy tank admittance' });
    expect(parse('   ')).toBeNull();
  });
});

describe('sources → candidates', () => {
  it('OpenAlex, incl. abstract from the inverted index', () => {
    const c = fromOA(OA_WORK);
    expect(c).toMatchObject({ pid: 'W123456789', id: '10.5555/test.001', kind: 'Journal', venue: 'Sample Robotics Letters', authors: ['Ada Example', 'Ben Sample'], src: 'OpenAlex' });
    expect(c.abstract).toBe('We study passivity of tanks passivity');
  });
  it('Crossref (JATS abstract stripped) and DataCite', () => {
    expect(fromCR(CR.message)).toMatchObject({ pid: 'DOI:10.5555~cr.002', date: '2024-07-02', kind: 'Conference', authors: ['Cleo Demo'], abstract: 'Impedance & admittance control .' });
    expect(fromDC(DC.data)).toMatchObject({ kind: 'Preprint', date: '2025-01-05', authors: ['Dee Placeholder'], abstract: 'We propose a thing.' });
  });
  it('helpers', () => {
    expect(invertedToText(null)).toBe('');
    expect(stripJats('<jats:p>Abstract: Hello <b>x</b></jats:p>')).toBe('Hello x');
    expect(sim('Energy tank admittance control', 'Admittance control with an energy tank')).toBeCloseTo(4 / 5);
  });
});

describe('lookup chain', () => {
  it('DOI: OpenAlex first', async () => {
    const f = fakeFetch({ 'works/doi:10.5555/test.001': OA_WORK });
    const r = await makeLookup(f).lookup('10.5555/test.001');
    expect(r[0]?.src).toBe('OpenAlex');
  });
  it('DOI: falls back to Crossref, then DataCite (arXiv)', async () => {
    const f = fakeFetch({ 'api.crossref.org/works/10.5555/cr.002': CR, 'api.datacite.org/dois/10.48550/arxiv.2501.01234': DC });
    const L = makeLookup(f);
    expect((await L.lookup('10.5555/CR.002'))[0]?.src).toBe('Crossref');
    expect((await L.lookup('arXiv:2501.01234'))[0]?.src).toBe('DataCite');
  });
  it('title search ranks by similarity; OpenAlex email added as mailto', async () => {
    const other = { ...OA_WORK, id: 'https://openalex.org/W9', title: 'Something else entirely about robots' };
    const f = fakeFetch({ 'works?filter=title.search': { results: [other, OA_WORK] } });
    const r = await makeLookup(f).lookup('energy tank admittance control');
    expect(r.map(c => c.pid)).toEqual(['W123456789', 'W9']);
    expect(r[0]!.score).toBeGreaterThan(0.5);
  });
  it('abstract for an existing paper: OpenAlex, then Crossref', async () => {
    const f = fakeFetch({ 'works/doi:10.5555/cr.002?select=abstract': { id: 'x' }, 'api.crossref.org/works/10.5555/cr.002': CR });
    const t = await makeLookup(f).abstractFor({ id: 'DOI:10.5555~cr.002', doi: '10.5555/cr.002', openalexId: '' });
    expect(t).toContain('Impedance & admittance');
  });
});

describe('duplicates + adding', () => {
  function eng() {
    const e = new Engine();
    e.apply([
      { op: 'set', col: 'papers', id: 'W1', doc: { title: 'Existing paper about passivity tanks', doi: '10.5555/old', openalexId: 'W1' } },
      { op: 'set', col: 'papers', id: 'DOI:10.48550~arxiv.2401.00001', doc: { title: 'Some arXiv paper', doi: '10.48550/arxiv.2401.00001', arxiv: '2401.00001' } },
    ]);
    return e;
  }
  it('flags same pid, DOI, arXiv, OpenAlex id or normalised title', () => {
    const idx = paperIndex(eng().collections);
    const b = blankCandidate();
    expect(dupOf({ ...b, title: 'x', pid: 'W1' }, idx)).toBe('W1');
    expect(dupOf({ ...b, title: 'x', id: '10.5555/OLD' }, idx)).toBe('W1');
    expect(dupOf({ ...b, title: 'EXISTING paper, about passivity-tanks!' }, idx)).toBe('W1');
    expect(dupOf({ ...b, title: 'x', id: '10.48550/arxiv.2401.00001' }, idx)).toBe('DOI:10.48550~arxiv.2401.00001');
    expect(dupOf({ ...b, title: 'A new one' }, idx)).toBeNull();
  });
  it('adds selected in one action with canonical docs; typed-in gets M: ids; dups skipped', () => {
    const e = eng();
    const cands = [fromOA(OA_WORK), fromDC(DC.data), { ...blankCandidate('My own typed title'), date: '2023' }, { ...blankCandidate(), title: 'Existing paper about passivity tanks' }];
    const { ops, pids } = addCandidatesOps(e.collections, cands);
    expect(pids).toHaveLength(3);
    const r = e.apply(ops, { label: 'Add 3 papers' });
    expect(new Set(r.events.map(x => x.act)).size).toBe(1);
    expect(e.get('papers', 'W123456789')).toMatchObject({ doi: '10.5555/test.001', year: 2025, origin: 'lookup', source: 'OpenAlex', openalexId: 'W123456789', abstract: expect.stringContaining('passivity') });
    expect(e.get('papers', 'DOI:10.48550~arxiv.2501.01234')).toMatchObject({ arxiv: '2501.01234', kind: 'Preprint' });
    expect(pids[2]).toMatch(/^M:/);
    expect(e.get('papers', pids[2]!)).toMatchObject({ origin: 'manual', year: 2023 });
  });
  it('candidateToPaper needs a title', () => expect(candidateToPaper(blankCandidate(), new Set())).toBeNull());
});

describe('fetch missing abstracts', () => {
  it('fills only papers without one, in batches, and can stop', async () => {
    const { MemoryAdapter } = await import('../../src/storage/memory');
    const { MemoryStore } = await import('../../src/storage/local');
    const { DbSession } = await import('../../src/core/sync');
    const { fetchAbstracts, missingAbstracts } = await import('../../src/modules/add_paper/abstracts');
    const drive = new MemoryAdapter();
    await drive.init();
    const ref = await drive.createDatabase('d', 'D');
    const s = await DbSession.open(drive, new MemoryStore(), { dbId: 'd', folderId: ref.folderId, name: 'D', created: '' });
    s.engine.apply([
      { op: 'set', col: 'papers', id: 'W1', doc: { title: 'a', openalexId: 'W1' } },
      { op: 'set', col: 'papers', id: 'W2', doc: { title: 'b', doi: '10.5555/b', abstract: 'already' } },
      { op: 'set', col: 'papers', id: 'M:x', doc: { title: 'typed, no id' } },
      { op: 'set', col: 'papers', id: 'DOI:10.5555~c', doc: { title: 'c', doi: '10.5555/c' } },
    ]);
    expect(missingAbstracts(s)).toEqual(['W1', 'DOI:10.5555~c']);
    const r = await fetchAbstracts(s, missingAbstracts(s), async p => (p.doi === '10.5555/c' ? '' : 'Found for ' + p.id), () => undefined, { delayMs: 0, batch: 1 });
    expect(r).toEqual({ done: 2, found: 1 });
    expect(s.engine.get('papers', 'W1')).toMatchObject({ abstract: 'Found for W1' });
    expect(s.engine.get('papers', 'W2')).toMatchObject({ abstract: 'already' });
    await s.stop();
  });
});
