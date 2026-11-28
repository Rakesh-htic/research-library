// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { inspectPdf } from '../../src/modules/pdf/inspect';
import { byHash, fits, inText, localMatch, lookupQueries, type PdfInfo } from '../../src/modules/pdf/match';
import { baseName, cleanName, uniquePath } from '../../src/modules/pdf/naming';
import { blankCandidate } from '../../src/modules/add_paper/lookup';
import { paperPdf } from '../fixtures/makePdf';
import type { PdfjsLib } from '../../src/modules/pdf/pdfjs';

let pdfjs: PdfjsLib;
beforeAll(async () => {
  // node: legacy build, worker in the same thread
  pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLib;
  (pdfjs.GlobalWorkerOptions as { workerSrc: string }).workerSrc = new URL('../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).href;
});
const blob = (bytes: Uint8Array, name = 'x.pdf') => Object.assign(new Blob([bytes], { type: 'application/pdf' }), { name });

describe('inspect (pdfinfo port)', () => {
  it('hash, DOI, arXiv, title from the largest font, first-page text', async () => {
    const info = await inspectPdf(blob(paperPdf({ title: 'Energy Tank Based Admittance Control for Contact', doi: '10.5555/Test.PDF.001.', arxiv: '2501.01234' }), 'orig.pdf'), pdfjs);
    expect(info.error).toBe('');
    expect(info.name).toBe('orig.pdf');
    expect(info.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(info.dois).toEqual(['10.5555/test.pdf.001']);
    expect(info.arxiv).toBe('2501.01234');
    expect(info.title).toBe('Energy Tank Based Admittance Control for Contact');
    expect(info.pages).toBe(1);
    expect(info.text).toContain('stability guarantees');
  });
  it('uses PDF metadata title when it looks real; ignores "Microsoft Word - …"', async () => {
    const a = await inspectPdf(blob(paperPdf({ title: 'Big font title here now', metaTitle: 'The Real Title From Metadata' })), pdfjs);
    expect(a.title).toBe('The Real Title From Metadata');
    const b = await inspectPdf(blob(paperPdf({ title: 'Big font title here now', metaTitle: 'Microsoft Word - draft.docx' })), pdfjs);
    expect(b.title).toBe('Big font title here now');
  });
  it('same bytes → same hash; a broken file reports an error instead of throwing', async () => {
    const bytes = paperPdf({ title: 'Same file twice for hashing' });
    const [a, b] = await Promise.all([inspectPdf(blob(bytes), pdfjs), inspectPdf(blob(bytes), pdfjs)]);
    expect(a.hash).toBe(b.hash);
    const bad = await inspectPdf(blob(new TextEncoder().encode('not a pdf')), pdfjs);
    expect(bad.error).not.toBe('');
  });
});

const info = (o: Partial<PdfInfo>): PdfInfo => ({ name: 'f.pdf', size: 1, hash: 'h', dois: [], arxiv: '', title: '', text: '', pages: 1, error: '', ...o });
const C = {
  papers: {
    W1: { title: 'Energy tank based admittance control for contact tasks', doi: '10.5555/a' },
    W2: { title: 'Impedance learning with reinforcement', doi: '10.48550/arxiv.2501.01234', arxiv: '2501.01234' },
    W3: { title: 'Passivity of variable stiffness controllers in physical interaction' },
  },
  files: { W9: { sha256: 'abc', path: 'pdfs/x.pdf' } },
};

describe('match rules', () => {
  it('local: DOI, then arXiv, then title (≥ 0.9) or title words in page-1 text', () => {
    expect(localMatch(info({ dois: ['10.5555/a'] }), C)).toBe('W1');
    expect(localMatch(info({ arxiv: '2501.01234' }), C)).toBe('W2');
    expect(localMatch(info({ title: 'Passivity of Variable Stiffness Controllers in Physical Interaction' }), C)).toBe('W3');
    expect(localMatch(info({ text: 'Journal X. Passivity of variable stiffness controllers in physical interaction. A. Author' }), C)).toBe('W3');
    expect(localMatch(info({ title: 'Something unrelated entirely here' }), C)).toBeNull();
  });
  it('online candidate fits when its title is in the PDF text (or similar title for short text)', () => {
    const cand = { ...blankCandidate(), title: 'Energy tank based admittance control' };
    expect(fits(cand, info({ text: 'x '.repeat(120) + 'energy tank based admittance control ' })) ).toBe(true);
    expect(fits(cand, info({ text: 'y '.repeat(150) }))).toBe(false);
    expect(fits(cand, info({ title: 'Energy tank based admittance control' }))).toBe(true);
    expect(inText('ab', 'ab')).toBe(0);
  });
  it('same file = same hash', () => {
    expect(byHash(C, 'abc')).toBe('W9');
    expect(byHash(C, 'zzz')).toBeNull();
  });
  it('lookup queries: DOIs, arXiv, title', () => {
    expect(lookupQueries(info({ dois: ['10.1/a'], arxiv: '2501.1', title: 'T' }))).toEqual(['10.1/a', 'arXiv:2501.1', 'T']);
  });
});

describe('naming', () => {
  it('{year}_{title}, filesystem-safe, unique', () => {
    expect(cleanName('Ergodic: Control (Coverage) — Ünknown/Surfaces!')).toBe('Ergodic_Control_Coverage_Unknown_Surfaces');
    expect(baseName({ date: '2026-08-06', title: 'ErgoSurf: Ergodic Control', venue: 'arXiv', ref: '10.48550/arxiv.2608.06208' })).toBe('2026_ErgoSurf_Ergodic_Control');
    expect(baseName({ date: '', title: 'No date', venue: 'V', ref: 'id' }, '{venue}-{year}-{id}')).toBe('V-nd-id');
    expect(uniquePath('2026_A', new Set(['pdfs/2026_A.pdf']))).toBe('pdfs/2026_A_2.pdf');
  });
});

import { Engine } from '../../src/core/engine';
import { addAnnOps, annotationsMarkdown, annotationsOf, deleteAnnOps, normaliseRects, updateAnnOps } from '../../src/modules/pdf/annotations';

describe('annotations', () => {
  it('normalises and merges selection rects per line', () => {
    const page = { left: 100, top: 50, width: 600, height: 800 };
    const r = normaliseRects(
      [
        { left: 160, top: 130, width: 120, height: 16 },
        { left: 280, top: 131, width: 60, height: 16 },
        { left: 160, top: 150, width: 200, height: 16 },
      ],
      page,
    );
    expect(r).toEqual([
      [0.1, 0.1, 0.3, 0.02],
      [0.1, 0.125, 0.3333, 0.02],
    ]);
  });
  it('add / comment / recolour / delete; markdown export', () => {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'W1', doc: { title: 'P', date: '2025', doi: '10.5555/x' } }]);
    const a = addAnnOps('W1', 2, [[0.1, 0.2, 0.3, 0.02]], '  the tank   energy ', 'green');
    e.apply(a.ops, { label: 'Highlight' });
    e.apply(updateAnnOps(e.collections, a.id, { comment: 'Key: $E_t > 0$', color: 'pink' }), { label: 'c' });
    const list = annotationsOf(e.collections, 'W1');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ page: 2, quote: 'the tank energy', color: 'pink', comment: 'Key: $E_t > 0$' });
    expect(annotationsMarkdown(e.collections, 'W1')).toContain('- **p. 2** (pink) > the tank energy\n  Key: $E_t > 0$');
    e.apply(deleteAnnOps(e.collections, a.id), { label: 'd' });
    expect(annotationsOf(e.collections, 'W1')).toEqual([]);
  });
});
