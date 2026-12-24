// Pen notes 2.12: paper per page, insert / move pages, old pages keep their shape, partial eraser, straight lines.
// SYNTHETIC data only.
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import {
  A4_RATIO,
  LEGACY_RATIO,
  addStrokeOps,
  eraseSplit,
  hits,
  insertPageOps,
  movePageOps,
  pagePaper,
  pageRatio,
  removeSketchPageOps,
  setPaperOps,
  setSketchPagesOps,
  sketchPages,
  straighten,
  strokeLength,
  strokePath,
  strokesOf,
} from '../../src/modules/ink/ink';

const paper = { title: 'A', doi: '10.5555/a', date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' };
const line = (y: number) => [0.1, y, 0.5, 0.2, y, 0.5, 0.3, y, 0.5, 0.4, y, 0.5, 0.5, y, 0.5];
function book(pages = 3) {
  const e = new Engine();
  e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper }]);
  e.apply(setSketchPagesOps(e.collections, 'A', pages));
  for (let p = 1; p <= pages; p++) e.apply(addStrokeOps({ pid: 'A', where: 'sketch', page: p, tool: 'pen', pen: 'ball', color: '#000', size: 3, pts: line(0.1 * p) }).ops);
  return e;
}
const pageOfY = (e: Engine) => Object.fromEntries(strokesOf(e.collections, 'A', 'sketch').map(s => [s.pts[1], s.page]));

describe('pen notes pages', () => {
  it('new pen notes are A4; pages made before 2.12 keep their shape', () => {
    const e = book(1);
    expect(pageRatio(e.collections, 'A')).toBeCloseTo(A4_RATIO);
    e.apply([{ op: 'set', col: 'sketches', id: 'A', doc: { pages: 2 } }]); // as saved by 2.1
    expect(pageRatio(e.collections, 'A')).toBe(LEGACY_RATIO);
    e.apply(setSketchPagesOps(e.collections, 'A', 3));
    expect(pageRatio(e.collections, 'A')).toBe(LEGACY_RATIO);
    expect(e.collections.sketches?.A).toEqual({ pages: 3 });
  });

  it('paper per page; a new page takes the last paper; all dots = nothing stored', () => {
    const e = book(2);
    expect(pagePaper(e.collections, 'A', 2)).toBe('dots');
    e.apply(setPaperOps(e.collections, 'A', 2, 'lines'));
    expect(e.collections.sketches?.A?.paper).toEqual(['dots', 'lines']);
    e.apply(setSketchPagesOps(e.collections, 'A', 3));
    expect(pagePaper(e.collections, 'A', 3)).toBe('lines');
    e.apply(setPaperOps(e.collections, 'A', 2, 'dots'));
    e.apply(setPaperOps(e.collections, 'A', 3, 'dots'));
    expect(e.collections.sketches?.A?.paper).toBeUndefined();
    expect(setPaperOps(e.collections, 'A', 9, 'grid')).toEqual([]);
  });

  it('insert, move and remove pages carry strokes and paper along', () => {
    const e = book(3);
    e.apply(setPaperOps(e.collections, 'A', 3, 'grid'));
    e.apply(insertPageOps(e.collections, 'A', 1, 'blank')); // new page 2
    expect(sketchPages(e.collections, 'A')).toBe(4);
    expect(pageOfY(e)).toEqual({ 0.1: 1, 0.2: 3, 0.3: 4 });
    expect([1, 2, 3, 4].map(n => pagePaper(e.collections, 'A', n))).toEqual(['dots', 'blank', 'dots', 'grid']);
    e.apply(movePageOps(e.collections, 'A', 4, -1));
    expect(pageOfY(e)).toEqual({ 0.1: 1, 0.2: 4, 0.3: 3 });
    expect(pagePaper(e.collections, 'A', 3)).toBe('grid');
    expect(movePageOps(e.collections, 'A', 1, -1)).toEqual([]);
    e.apply(removeSketchPageOps(e.collections, 'A', 2));
    expect(pageOfY(e)).toEqual({ 0.1: 1, 0.2: 3, 0.3: 2 });
    expect([1, 2, 3].map(n => pagePaper(e.collections, 'A', n))).toEqual(['dots', 'grid', 'dots']);
    // one undo puts a move back
    e.apply(movePageOps(e.collections, 'A', 1, 1), { label: 'Move page' });
    e.undo();
    expect(pageOfY(e)).toEqual({ 0.1: 1, 0.2: 3, 0.3: 2 });
  });

  it('the pen kind is stored for pens only; every kind draws', () => {
    const pen = addStrokeOps({ pid: 'A', where: 'sketch', page: 1, tool: 'pen', pen: 'pencil', color: '#000', size: 3, pts: line(0.5) }).ops[0] as { doc: Record<string, unknown> };
    expect(pen.doc.pen).toBe('pencil');
    const hl = addStrokeOps({ pid: 'A', where: 'sketch', page: 1, tool: 'hl', pen: 'ball', color: '#ff0', size: 12, pts: line(0.5) }).ops[0] as { doc: Record<string, unknown> };
    expect(hl.doc.pen).toBeUndefined();
    for (const k of ['fountain', 'ball', 'pencil'] as const) expect(strokePath({ pts: line(0.5), size: 3, tool: 'pen', pen: k }, 600, 850)).toMatch(/^M .* Z$/);
  });
});

describe('partial eraser and straight lines', () => {
  it('rubbing the middle leaves two pieces; the ends alone leave one; everything leaves none', () => {
    const pts = line(0.5);
    const xs = (p: number[]) => p.filter((_, i) => i % 3 === 0);
    const mid = eraseSplit(pts, 0.3, 0.5, 0.02);
    expect(mid).toHaveLength(2);
    expect(xs(mid[0]!)[0]).toBe(0.1);
    expect(Math.max(...xs(mid[0]!))).toBeLessThanOrEqual(0.28 + 1e-9);
    expect(Math.min(...xs(mid[1]!))).toBeGreaterThanOrEqual(0.32 - 1e-9);
    expect(xs(mid[1]!).at(-1)).toBe(0.5);
    expect(eraseSplit(pts, 0.1, 0.5, 0.02)).toHaveLength(1);
    expect(eraseSplit(pts, 0.3, 0.5, 0.5)).toEqual([]);
    expect(eraseSplit(pts, 0.3, 0.9, 0.02)).toEqual([pts]); // not touched: unchanged
  });

  it('a fast stroke (points far apart) is still hit and cut between its points', () => {
    const fast = [0.1, 0.5, 0.5, 0.9, 0.5, 0.5];
    expect(hits({ pts: fast }, 0.5, 0.505, 0.01)).toBe(true);
    expect(hits({ pts: fast }, 0.5, 0.6, 0.01)).toBe(false);
    const cut = eraseSplit(fast, 0.5, 0.5, 0.02);
    expect(cut).toHaveLength(2);
    expect(Math.max(...cut[0]!.filter((_, i) => i % 3 === 0))).toBeLessThan(0.49);
  });

  it('straighten: a dense straight line from start to end that the eraser can hit', () => {
    const wobbly = [0.1, 0.5, 0.4, 0.2, 0.53, 0.6, 0.3, 0.47, 0.5, 0.5, 0.5, 0.5];
    const s = straighten(wobbly);
    expect(s.slice(0, 2)).toEqual([0.1, 0.5]);
    expect(s.slice(-3, -1)).toEqual([0.5, 0.5]);
    for (let i = 1; i < s.length; i += 3) expect(s[i]).toBeCloseTo(0.5);
    expect(s.length / 3).toBeGreaterThan(70);
    expect(hits({ pts: s }, 0.33, 0.5, 0.004)).toBe(true);
    expect(strokeLength(s)).toBeCloseTo(0.4);
    expect(straighten([0.1, 0.1, 0.5])).toEqual([0.1, 0.1, 0.5]);
  });
});

describe('ink quality (2.13.1)', () => {
  it('a smooth curve through sparse points: passes through them, adds points between', async () => {
    const { curveThrough, pressureCurve } = await import('../../src/modules/ink/ink');
    const pts: [number, number, number][] = [[0, 0, 0.3], [20, 10, 0.4], [40, 0, 0.5], [60, 10, 0.4]];
    const c = curveThrough(pts);
    expect(c.length).toBeGreaterThan(30);
    for (const p of pts) expect(c.some(q => q[0] === p[0] && q[1] === p[1])).toBe(true);
    expect(curveThrough(pts.slice(0, 2))).toHaveLength(2);
    // light pressure stays readable, hard pressure is bolder, never past 1
    expect(pressureCurve(0.15)).toBeGreaterThan(0.4);
    expect(pressureCurve(0.9)).toBeGreaterThan(pressureCurve(0.3));
    expect(pressureCurve(2)).toBe(1);
  });
});
