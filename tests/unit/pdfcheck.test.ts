// Wrong-PDF check, PDF remove, column widths. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { checkFit, localMatch, phraseIn, type PdfInfo } from '../../src/modules/pdf/match';
import { removePdfOps } from '../../src/modules/pdf/files';
import { setWidthOps, widthsOf } from '../../src/modules/list/colWidths';
import type { Collections } from '../../src/core/schemas';

const info = (p: Partial<PdfInfo>): PdfInfo => ({ name: 'x.pdf', size: 1, hash: 'h', dois: [], arxiv: '', title: '', text: '', pages: 1, error: '', ...p });
const paper = { title: 'Adaptive admittance control for robotic ultrasound scanning', doi: '10.5555/a.1', arxiv: '' };

describe('checkFit', () => {
  it('same DOI, same arXiv id or title on the first pages → ok', () => {
    expect(checkFit(info({ dois: ['10.5555/a.1'] }), paper).ok).toBe(true);
    expect(checkFit(info({ arxiv: '2401.00001' }), { title: 'x', arxiv: '2401.00001' }).ok).toBe(true);
    expect(checkFit(info({ text: 'Journal X. Adaptive admittance control for robotic ultrasound scanning. Abstract …' }), paper).ok).toBe(true);
  });
  it('another DOI, missing title or no text → warn with a reason', () => {
    const a = checkFit(info({ dois: ['10.5555/b.2'], text: 'Bees and honey: a long study of hives and their keepers in summer.', title: 'Bees and honey' }), paper);
    expect(a).toMatchObject({ ok: false, pdfTitle: 'Bees and honey' });
    expect(a.reason).toContain('10.5555/b.2');
    expect(checkFit(info({ text: 'A completely different paper about planetary gearboxes and lubrication schedules.' }), paper).reason).toContain('title was not found');
    expect(checkFit(info({ text: '' }), paper).reason).toContain('No readable text');
  });
});

describe('removePdfOps', () => {
  it('trashes the file and its highlights only', () => {
    const c: Collections = {
      files: { P1: { path: 'pdfs/2025_A.pdf', driveId: 'd1' } },
      annotations: { a1: { pid: 'P1' }, a2: { pid: 'P2' } },
    };
    expect(removePdfOps(c, 'P1')).toEqual([
      { op: 'file', kind: 'trash', from: 'pdfs/2025_A.pdf', to: 'trash/2025_A.pdf', driveId: 'd1' },
      { op: 'del', col: 'files', id: 'P1' },
      { op: 'del', col: 'annotations', id: 'a1' },
    ]);
    expect(removePdfOps(c, 'P9')).toEqual([]);
  });
});

describe('column widths', () => {
  it('defaults, saved widths, live draft, minimum, reset', () => {
    const cols = [{ id: 'c1', name: 'Robot', type: 'choice', options: [], fields: [], order: 1, hidden: false }] as unknown as Parameters<typeof widthsOf>[1];
    const w0 = Object.fromEntries(widthsOf({}, cols));
    expect(w0).toMatchObject({ title: 340, 'c:c1': 150, notes: 300 });
    const ops = setWidthOps({ settings: { db: { rowsPerPage: 50 } } }, 'title', 20);
    const db = (ops[0] as { doc: Record<string, unknown> }).doc;
    expect(db).toEqual({ rowsPerPage: 50, colWidths: { title: 60 } }); // min 60, other settings kept
    const c: Collections = { settings: { db } };
    expect(Object.fromEntries(widthsOf(c, cols)).title).toBe(60);
    expect(Object.fromEntries(widthsOf(c, cols, { title: 500 })).title).toBe(500);
    expect((setWidthOps(c, 'title', null)[0] as { doc: Record<string, unknown> }).doc.colWidths).toEqual({});
  });
});

describe('phraseIn: the title must appear in order, not just its words', () => {
  const title = 'Admittance-based robot force control without velocity and force sensors';
  it('in order → 1; scattered over an abstract → low', () => {
    expect(phraseIn(title, 'IEEE RAL. Admittance-based robot force control without velocity and force sensors. J. Doe')).toBe(1);
    const abstract = 'We present adaptive impedance and admittance controls for robot interaction without force sensors; velocity is estimated and based on control of force.';
    expect(phraseIn(title, abstract)).toBeLessThan(0.5);
  });
  it('localMatch ignores a paper whose title words are only scattered in the PDF', () => {
    const c = { papers: { P1: { title } } };
    const info = { name: 'x.pdf', size: 1, hash: 'h', dois: [], arxiv: '', title: 'Adaptive impedance and admittance controls for pHRI with force-sensorless', text: 'Adaptive impedance and admittance controls for pHRI with force-sensorless … admittance based robot force control without velocity measurement and force sensors is studied', pages: 1, error: '' };
    expect(localMatch(info, c)).toBeNull();
  });
});
