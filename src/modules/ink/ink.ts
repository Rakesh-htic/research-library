// Handwriting (2.1): strokes on PDF pages and on sketch pages. One `inks/{id}` doc per stroke (small, undoable,
// synced); `sketches/{pid}.pages` = how many sketch pages a paper has. Points are stored relative to the page
// (x, y in 0..1, pressure 0..1, 4 decimals), so ink stays in place at any zoom.
import { getStroke } from 'perfect-freehand';
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';

export type InkTool = 'pen' | 'hl' | 'eraser';
export type Stroke = { id: string; pid: string; where: 'pdf' | 'sketch'; page: number; tool: 'pen' | 'hl'; color: string; size: number; pts: number[] };

/** Ink colours: theme-independent so ink looks the same on white pages in every theme. */
export const INK_COLORS = ['#1f2328', '#2b4c7e', '#b4232f', '#1f7a4d', '#9a5b13', '#6e2b85'];
export const HL_COLORS = ['#ffe45c', '#8fe3a2', '#9cc7ff', '#ffa3c9', '#ffbe7a'];

export function strokesOf(c: Collections, pid: string, where: 'pdf' | 'sketch', page?: number): Stroke[] {
  const out: Stroke[] = [];
  for (const [id, d] of Object.entries(c.inks ?? {})) if (d.pid === pid && d.where === where && (page === undefined || d.page === page)) out.push({ id, ...(d as Omit<Stroke, 'id'>) });
  return out;
}
export const sketchPages = (c: Collections, pid: string): number => Number(c.sketches?.[pid]?.pages ?? 0);

const r4 = (n: number) => Math.round(n * 10000) / 10000;
export function addStrokeOps(s: Omit<Stroke, 'id'>): { id: string; ops: Op[] } {
  const id = shortId('k');
  return { id, ops: [{ op: 'set', col: 'inks', id, doc: { ...s, pts: s.pts.map(r4) } }] };
}
export const deleteStrokesOps = (ids: string[]): Op[] => ids.map(id => ({ op: 'del' as const, col: 'inks', id }));
export function setSketchPagesOps(c: Collections, pid: string, pages: number): Op[] {
  return pages > 0 ? [{ op: 'set', col: 'sketches', id: pid, doc: { ...(c.sketches?.[pid] ?? {}), pages } }] : c.sketches?.[pid] ? [{ op: 'del', col: 'sketches', id: pid }] : [];
}
/** Remove a sketch page: its strokes go, later pages move up by one. */
export function removeSketchPageOps(c: Collections, pid: string, page: number): Op[] {
  const ops: Op[] = [];
  for (const st of strokesOf(c, pid, 'sketch')) {
    if (st.page === page) ops.push({ op: 'del', col: 'inks', id: st.id });
    else if (st.page > page) ops.push({ op: 'set', col: 'inks', id: st.id, doc: { ...(c.inks![st.id] as object), page: st.page - 1 } });
  }
  return [...ops, ...setSketchPagesOps(c, pid, sketchPages(c, pid) - 1)];
}

/** SVG path of a stroke at a given page size (perfect-freehand outline). */
export function strokePath(s: Pick<Stroke, 'pts' | 'size' | 'tool'>, w: number, h: number): string {
  const pts: [number, number, number][] = [];
  for (let i = 0; i + 1 < s.pts.length; i += 3) pts.push([s.pts[i]! * w, s.pts[i + 1]! * h, s.pts[i + 2] ?? 0.5]);
  const size = s.size * (w / 600); // sizes are for a 600 px wide page; scale with zoom
  const outline = getStroke(pts, { size, thinning: s.tool === 'hl' ? 0 : 0.6, smoothing: 0.5, streamline: 0.45, simulatePressure: pts.every(p => p[2] === 0.5), last: true });
  if (!outline.length) return '';
  const d = outline.reduce((acc, [x0, y0], i, arr) => {
    const [x1, y1] = arr[(i + 1) % arr.length]!;
    acc.push(x0!.toFixed(1), y0!.toFixed(1), ((x0! + x1!) / 2).toFixed(1), ((y0! + y1!) / 2).toFixed(1));
    return acc;
  }, ['M', ...outline[0]!.map(n => n.toFixed(1)), 'Q'] as string[]);
  return d.join(' ') + ' Z';
}

/** Is page point (x, y) (0..1) within `r` (0..1) of the stroke's centre line? For the eraser. */
export function hits(s: Stroke, x: number, y: number, r: number): boolean {
  for (let i = 0; i + 1 < s.pts.length; i += 3) {
    const dx = s.pts[i]! - x;
    const dy = s.pts[i + 1]! - y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}
