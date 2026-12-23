// Lasso (2.13): circle ink, text boxes and images to move, resize, recolour, copy, cut, duplicate or delete.
// Pure geometry on page units (0..1), plus the clipboard (this tab; copy on one page, paste on another).
import { create } from 'zustand';
import type { InkItem, NewItem, Stroke } from './ink';

/** Is (x, y) inside the polygon [x0, y0, x1, y1, …]? */
export function inside(poly: number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 2; i + 1 < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i]!, poly[i + 1]!, poly[j]!, poly[j + 1]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) hit = !hit;
  }
  return hit;
}

/** What the lasso caught: strokes with at least half their points inside, items whose centre is inside. */
export function caught(poly: number[], strokes: Stroke[], items: InkItem[] = []): { strokes: string[]; items: string[] } {
  if (poly.length < 6) return { strokes: [], items: [] };
  const s = strokes.filter(k => {
    let n = 0;
    let t = 0;
    for (let i = 0; i + 1 < k.pts.length; i += 3, t++) if (inside(poly, k.pts[i]!, k.pts[i + 1]!)) n++;
    return t > 0 && n / t >= 0.5;
  });
  const it = items.filter(b => inside(poly, b.x + b.w / 2, b.y + b.h / 2));
  return { strokes: s.map(k => k.id), items: it.map(b => b.id) };
}

export type Box = { x0: number; y0: number; x1: number; y1: number };
export function bounds(strokes: Pick<Stroke, 'pts' | 'size'>[], items: Pick<InkItem, 'x' | 'y' | 'w' | 'h'>[] = [], pad = 0): Box | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const k of strokes)
    for (let i = 0; i + 1 < k.pts.length; i += 3) {
      x0 = Math.min(x0, k.pts[i]!);
      x1 = Math.max(x1, k.pts[i]!);
      y0 = Math.min(y0, k.pts[i + 1]!);
      y1 = Math.max(y1, k.pts[i + 1]!);
    }
  for (const b of items) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}

/** Move by (dx, dy) and scale by k around (ax, ay). */
export type Xform = { dx: number; dy: number; k: number; ax: number; ay: number };
export const NO_MOVE: Xform = { dx: 0, dy: 0, k: 1, ax: 0, ay: 0 };
export function movePts(pts: number[], t: Xform): number[] {
  const out = pts.slice();
  for (let i = 0; i + 1 < out.length; i += 3) {
    out[i] = t.ax + (out[i]! - t.ax) * t.k + t.dx;
    out[i + 1] = t.ay + (out[i + 1]! - t.ay) * t.k + t.dy;
  }
  return out;
}
export const moveStroke = <S extends Pick<Stroke, 'pts' | 'size'>>(s: S, t: Xform): S => ({ ...s, pts: movePts(s.pts, t), size: t.k === 1 ? s.size : Math.round(s.size * t.k * 100) / 100 });
export function moveItem<I extends Pick<InkItem, 'x' | 'y' | 'w' | 'h' | 'size'>>(b: I, t: Xform): I {
  const out = { ...b, x: t.ax + (b.x - t.ax) * t.k + t.dx, y: t.ay + (b.y - t.ay) * t.k + t.dy, w: b.w * t.k, h: b.h * t.k };
  if (b.size !== undefined && t.k !== 1) out.size = Math.round(b.size * t.k * 10) / 10;
  return out;
}

// ---- clipboard ----
type ClipStroke = Omit<Stroke, 'id' | 'pid' | 'where' | 'page'>;
type ClipItem = Omit<NewItem, 'pid' | 'where' | 'page'>;
type Clip = { strokes: ClipStroke[]; items: ClipItem[]; from: string; pastes: number; set(c: { strokes: ClipStroke[]; items: ClipItem[]; from: string }): void; pasted(): void };
export const useInkClip = create<Clip>(set => ({ strokes: [], items: [], from: '', pastes: 0, set: c => set({ ...c, pastes: 0 }), pasted: () => set(s => ({ pastes: s.pastes + 1 })) }));

export function copyToClip(strokes: Stroke[], items: InkItem[], from: string) {
  useInkClip.getState().set({
    strokes: strokes.map(({ id: _i, pid: _p, where: _w, page: _g, ...r }) => (void [_i, _p, _w, _g], r)),
    items: items.map(({ id: _i, pid: _p, where: _w, page: _g, ...r }) => (void [_i, _p, _w, _g], r)),
    from,
  });
}
/** What to add for a paste on page `to` (shifted a little when pasting onto the same page again). */
export function pasteFromClip(pid: string, where: 'pdf' | 'sketch', page: number, to: string): { add: Omit<Stroke, 'id'>[]; addItems: NewItem[] } | null {
  const c = useInkClip.getState();
  if (!c.strokes.length && !c.items.length) return null;
  const off = c.from === to ? 0.02 * (c.pastes + 1) : 0;
  const t: Xform = { ...NO_MOVE, dx: off, dy: off };
  c.pasted();
  return {
    add: c.strokes.map(s => ({ ...moveStroke(s, t), pid, where, page })),
    addItems: c.items.map(b => ({ ...moveItem(b, t), pid, where, page })),
  };
}
