// Handwriting: stroke paths, eraser hits, sketch pages, travel with papers. SYNTHETIC data only.
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { A4_RATIO, addStrokeOps, hits, removeSketchPageOps, setSketchPagesOps, sketchPages, strokePath, strokesOf, type Stroke } from '../../src/modules/ink/ink';
import { deletePapersOps } from '../../src/modules/list/ops';
import { makeBundle } from '../../src/exporters/rl-interchange';
import { planMerge } from '../../src/io/merge';

const paper = (title: string, doi: string) => ({ title, doi, date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' });
const line = (y: number) => [0.1, y, 0.5, 0.3, y, 0.6, 0.5, y, 0.7];

describe('ink', () => {
  it('stroke path, rounded points, eraser hit test', () => {
    const { ops } = addStrokeOps({ pid: 'A', where: 'pdf', page: 1, tool: 'pen', color: '#000', size: 4, pts: [0.123456, 0.5, 0.5, 0.4, 0.5, 0.5] });
    expect((ops[0] as unknown as { doc: { pts: number[] } }).doc.pts[0]).toBe(0.1235);
    const s: Stroke = { id: 'k', pid: 'A', where: 'pdf', page: 1, tool: 'pen', color: '#000', size: 4, pts: line(0.5) };
    expect(strokePath(s, 600, 800)).toMatch(/^M [\d.]+ [\d.]+ Q .* Z$/);
    expect(hits(s, 0.3, 0.505, 0.02)).toBe(true);
    expect(hits(s, 0.3, 0.7, 0.02)).toBe(false);
  });
  it('sketch pages: add, remove a page moves later strokes up', () => {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper('A', '10.5555/a') }]);
    e.apply(setSketchPagesOps(e.collections, 'A', 3));
    for (const page of [1, 2, 3]) e.apply(addStrokeOps({ pid: 'A', where: 'sketch', page, tool: 'pen', color: '#000', size: 4, pts: line(0.1 * page) }).ops);
    e.apply(removeSketchPageOps(e.collections, 'A', 2));
    expect(sketchPages(e.collections, 'A')).toBe(2);
    expect(strokesOf(e.collections, 'A', 'sketch').map(s => s.page).sort()).toEqual([1, 2]);
  });
  it('travel with their paper: Trash, export, merge (no duplicates on a second import)', () => {
    const e = new Engine();
    e.apply([
      { op: 'set', col: 'papers', id: 'A', doc: paper('A', '10.5555/a') },
      { op: 'set', col: 'papers', id: 'B', doc: paper('B', '10.5555/b') },
    ]);
    e.apply(addStrokeOps({ pid: 'A', where: 'pdf', page: 1, tool: 'hl', color: '#ff0', size: 16, pts: line(0.2) }).ops);
    e.apply(addStrokeOps({ pid: 'B', where: 'pdf', page: 1, tool: 'pen', color: '#000', size: 4, pts: line(0.4) }).ops);
    e.apply(setSketchPagesOps(e.collections, 'A', 1));
    const b = makeBundle(e.collections, 'x', ['A']);
    expect(Object.values(b.collections.inks ?? {}).map(k => k.pid)).toEqual(['A']);
    expect(b.collections.sketches).toEqual({ A: { pages: 1, ratio: A4_RATIO } });
    const target = new Engine();
    target.apply(planMerge(target.collections, b).ops);
    expect(strokesOf(target.collections, 'A', 'pdf')).toHaveLength(1);
    expect(planMerge(target.collections, b).ops.filter(o => o.op === 'set' && o.col === 'inks')).toEqual([]);
    e.apply(deletePapersOps(e.collections, ['A']));
    expect(strokesOf(e.collections, 'A', 'pdf')).toEqual([]);
    expect(e.collections.sketches?.A).toBeUndefined();
  });
});
