// Lasso and page items (2.13). SYNTHETIC data only.
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { addStrokeOps, changeOps, insertPageOps, itemsOf, movePageOps, removeSketchPageOps, setSketchPagesOps, strokesOf, type InkItem, type Stroke } from '../../src/modules/ink/ink';
import { NO_MOVE, bounds, caught, copyToClip, inside, moveItem, movePts, moveStroke, pasteFromClip, useInkClip } from '../../src/modules/ink/lasso';
import { deletePapersOps } from '../../src/modules/list/ops';
import { mediaOf } from '../../src/modules/media/media';
import { planMerge } from '../../src/io/merge';
import { makeBundle } from '../../src/exporters/rl-interchange';

const sq = [0.1, 0.1, 0.5, 0.1, 0.5, 0.5, 0.1, 0.5]; // a square loop
const stroke = (id: string, x: number, y: number): Stroke => ({ id, pid: 'A', where: 'sketch', page: 1, tool: 'pen', color: '#000', size: 4, pts: [x, y, 0.5, x + 0.05, y, 0.5, x + 0.1, y, 0.5] });
const text = (id: string, x: number, y: number): InkItem => ({ id, pid: 'A', where: 'sketch', page: 1, kind: 'text', x, y, w: 0.1, h: 0.05, text: 'T', size: 16 });
const paper = { title: 'A', doi: '10.5555/a', date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' };

describe('lasso geometry', () => {
  it('inside / caught: strokes mostly inside, items by their centre', () => {
    expect(inside(sq, 0.3, 0.3)).toBe(true);
    expect(inside(sq, 0.6, 0.3)).toBe(false);
    const got = caught(sq, [stroke('in', 0.2, 0.2), stroke('third', 0.46, 0.3), stroke('out', 0.7, 0.7)], [text('t', 0.2, 0.3), text('u', 0.6, 0.6)]);
    expect(got).toEqual({ strokes: ['in'], items: ['t'] });
    expect(caught([0, 0], [stroke('in', 0.2, 0.2)])).toEqual({ strokes: [], items: [] });
  });
  it('bounds, move and scale', () => {
    expect(bounds([stroke('a', 0.2, 0.2)], [text('t', 0.1, 0.4)])).toEqual({ x0: 0.1, y0: 0.2, x1: 0.30000000000000004, y1: 0.45 });
    expect(bounds([])).toBeNull();
    expect(movePts([0.2, 0.2, 0.5], { dx: 0.1, dy: 0, k: 2, ax: 0.1, ay: 0.1 })).toEqual([0.4, 0.30000000000000004, 0.5]);
    expect(moveStroke(stroke('a', 0.2, 0.2), { ...NO_MOVE, k: 2 }).size).toBe(8);
    const m = moveItem(text('t', 0.2, 0.2), { dx: 0, dy: 0.1, k: 2, ax: 0.2, ay: 0.2 });
    expect([m.x, m.y, m.w, m.size]).toEqual([0.2, 0.30000000000000004, 0.2, 32]);
  });
  it('copy and paste: same page is shifted, another page is not', () => {
    copyToClip([stroke('a', 0.2, 0.2)], [text('t', 0.3, 0.3)], 'A|sketch|1');
    const same = pasteFromClip('A', 'sketch', 1, 'A|sketch|1')!;
    expect(same.add[0]!.pts[0]).toBeCloseTo(0.22);
    expect(same.addItems[0]!.page).toBe(1);
    const other = pasteFromClip('A', 'sketch', 2, 'A|sketch|2')!;
    expect(other.add[0]!.pts[0]).toBeCloseTo(0.2);
    expect(other.add[0]!.page).toBe(2);
    useInkClip.getState().set({ strokes: [], items: [], from: '' });
    expect(pasteFromClip('A', 'sketch', 1, 'x')).toBeNull();
  });
});

describe('page items in the database', () => {
  function book() {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper }]);
    e.apply(setSketchPagesOps(e.collections, 'A', 2));
    e.apply(addStrokeOps({ pid: 'A', where: 'sketch', page: 1, tool: 'pen', color: '#000', size: 4, pts: [0.1, 0.1, 0.5, 0.2, 0.1, 0.5] }).ops);
    e.apply([
      { op: 'set', col: 'media', id: 'm1', doc: { pid: 'A', kind: 'image', name: 'rig.png', path: 'media/rig.png', driveId: 'd1', caption: '', added: '2026-01-01', onPage: true } },
      { op: 'set', col: 'media', id: 'm2', doc: { pid: 'A', kind: 'image', name: 'fig.png', path: 'media/fig.png', driveId: 'd2', caption: '', added: '2026-01-02' } },
    ]);
    e.apply(changeOps(e.collections, { addItems: [{ pid: 'A', where: 'sketch', page: 2, kind: 'text', x: 0.1, y: 0.1, w: 0.4, h: 0.03, text: 'Note', color: '#000', size: 16 }, { pid: 'A', where: 'sketch', page: 2, kind: 'image', x: 0.2, y: 0.2, w: 0.5, h: 0.3, media: 'm1' }] }));
    return e;
  }
  it('lasso changes are one action: set / delete / add strokes and items', () => {
    const e = book();
    const [s] = strokesOf(e.collections, 'A', 'sketch');
    const [t] = itemsOf(e.collections, 'A', 'sketch').filter(b => b.kind === 'text');
    e.apply(changeOps(e.collections, { set: [{ ...s!, color: '#b4232f' }], setItems: [{ ...t!, x: 0.3 }] }), { label: 'Recolour' });
    expect(strokesOf(e.collections, 'A', 'sketch')[0]!.color).toBe('#b4232f');
    expect(itemsOf(e.collections, 'A', 'sketch').find(b => b.kind === 'text')!.x).toBe(0.3);
    e.undo();
    expect(strokesOf(e.collections, 'A', 'sketch')[0]!.color).toBe('#000');
  });
  it("page images aren't in the paper's media; deleting the last one sends its file to trash", () => {
    const e = book();
    expect(mediaOf(e.collections, 'A').map(m => m.id)).toEqual(['m2']);
    const img = itemsOf(e.collections, 'A', 'sketch').find(b => b.kind === 'image')!;
    // a copy shares the file: deleting one keeps it
    e.apply(changeOps(e.collections, { addItems: [{ ...img, x: 0.5 }] }));
    expect(changeOps(e.collections, { delItems: [img.id] }).some(o => o.op === 'file')).toBe(false);
    const both = itemsOf(e.collections, 'A', 'sketch').filter(b => b.kind === 'image').map(b => b.id);
    const ops = changeOps(e.collections, { delItems: both });
    expect(ops.some(o => o.op === 'file' && o.kind === 'trash')).toBe(true);
    expect(ops.some(o => o.op === 'del' && o.col === 'media' && o.id === 'm1')).toBe(true);
  });
  it('items follow page insert / move / delete, and travel or go with their paper', () => {
    const e = book();
    e.apply(insertPageOps(e.collections, 'A', 0));
    expect(itemsOf(e.collections, 'A', 'sketch').map(b => b.page)).toEqual([3, 3]);
    e.apply(movePageOps(e.collections, 'A', 3, -1));
    expect(itemsOf(e.collections, 'A', 'sketch').map(b => b.page)).toEqual([2, 2]);
    const bundle = makeBundle(e.collections, 'x', ['A']);
    expect(Object.keys(bundle.collections.inkitems ?? {})).toHaveLength(2);
    const t = new Engine();
    t.apply(planMerge(t.collections, bundle).ops);
    expect(itemsOf(t.collections, 'A', 'sketch')).toHaveLength(2);
    expect(t.collections.sketches?.A?.ratio).toBeCloseTo(297 / 210); // shape kept on import
    e.apply(removeSketchPageOps(e.collections, 'A', 2));
    expect(itemsOf(e.collections, 'A', 'sketch')).toHaveLength(0);
    expect(e.collections.media?.m1).toBeUndefined();
    const e2 = book();
    e2.apply(deletePapersOps(e2.collections, ['A']));
    expect(Object.keys(e2.collections.inkitems ?? {})).toHaveLength(0);
  });
});
