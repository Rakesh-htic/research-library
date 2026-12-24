// Handwriting (2.1): strokes on PDF pages and on pen-note pages. One `inks/{id}` doc per stroke (small, undoable,
// synced); `sketches/{pid}` = the paper's pen-note pages. Points are stored relative to the page
// (x, y in 0..1, pressure 0..1, 4 decimals), so ink stays in place at any zoom.
// 2.12: pen kinds (fountain / ball / pencil), paper per page, A4 pages, insert / move pages, partial eraser,
// straight lines. All additive: older app versions draw every stroke as a pen and ignore the paper.
import { getStroke } from 'perfect-freehand';
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';

export type InkTool = 'pen' | 'hl' | 'eraser' | 'lasso' | 'text';
export type PenKind = 'fountain' | 'ball' | 'pencil';
export type Stroke = { id: string; pid: string; where: 'pdf' | 'sketch'; page: number; tool: 'pen' | 'hl'; pen?: PenKind; color: string; size: number; pts: number[] };

/** Ink colours: theme-independent so ink looks the same on white pages in every theme. */
export const INK_COLORS = ['#1f2328', '#2b4c7e', '#b4232f', '#1f7a4d', '#9a5b13', '#6e2b85'];
export const HL_COLORS = ['#ffe45c', '#8fe3a2', '#9cc7ff', '#ffa3c9', '#ffbe7a'];

// ---- pages ----------------------------------------------------------------------------------------------
export type PaperStyle = 'dots' | 'lines' | 'grid' | 'blank';
export const PAPERS: { id: PaperStyle; label: string }[] = [
  { id: 'dots', label: 'Dots' },
  { id: 'lines', label: 'Lines' },
  { id: 'grid', label: 'Grid' },
  { id: 'blank', label: 'Blank' },
];
/** Page height / width. Pages made before 2.12 keep 1.3; new pen notes are A4 (297 / 210 mm). */
export const LEGACY_RATIO = 1.3;
export const A4_RATIO = 297 / 210;
/** Page width in mm (A4), for paper spacing. */
export const PAGE_MM = 210;

type SketchDoc = { pages?: number; ratio?: number; paper?: string[] };
const sk = (c: Collections, pid: string) => (c.sketches?.[pid] ?? {}) as SketchDoc;

export function strokesOf(c: Collections, pid: string, where: 'pdf' | 'sketch', page?: number): Stroke[] {
  const out: Stroke[] = [];
  for (const [id, d] of Object.entries(c.inks ?? {})) if (d.pid === pid && d.where === where && (page === undefined || d.page === page)) out.push({ id, ...(d as Omit<Stroke, 'id'>) });
  return out;
}
export const sketchPages = (c: Collections, pid: string): number => Number(sk(c, pid).pages ?? 0);
export const pageRatio = (c: Collections, pid: string): number => Number(sk(c, pid).ratio) || LEGACY_RATIO;
const isPaper = (v: unknown): v is PaperStyle => PAPERS.some(p => p.id === v);
export function pagePaper(c: Collections, pid: string, page: number): PaperStyle {
  const v = sk(c, pid).paper?.[page - 1];
  return isPaper(v) ? v : 'dots';
}
function papersOf(c: Collections, pid: string): PaperStyle[] {
  return Array.from({ length: sketchPages(c, pid) }, (_, i) => pagePaper(c, pid, i + 1));
}
function sketchDocOps(c: Collections, pid: string, pages: number, paper: PaperStyle[]): Op[] {
  if (pages <= 0) return c.sketches?.[pid] ? [{ op: 'del', col: 'sketches', id: pid }] : [];
  const cur = sk(c, pid);
  // new pen notes are A4; existing ones keep their shape
  const ratio = c.sketches?.[pid] ? cur.ratio : A4_RATIO;
  const doc: Record<string, unknown> = { ...(c.sketches?.[pid] ?? {}), pages };
  if (ratio) doc.ratio = ratio;
  const p = paper.slice(0, pages);
  if (p.some(x => x !== 'dots')) doc.paper = p;
  else delete doc.paper;
  return [{ op: 'set', col: 'sketches', id: pid, doc }];
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;
export function addStrokeOps(s: Omit<Stroke, 'id'>): { id: string; ops: Op[] } {
  const id = shortId('k');
  const doc: Record<string, unknown> = { ...s, pts: s.pts.map(r4) };
  if (!s.pen || s.tool !== 'pen') delete doc.pen;
  return { id, ops: [{ op: 'set', col: 'inks', id, doc }] };
}
export const deleteStrokesOps = (ids: string[]): Op[] => ids.map(id => ({ op: 'del' as const, col: 'inks', id }));
/** Eraser result: strokes removed, and (partial eraser) the pieces left of them. One undo step. */
export const eraseOps = (ids: string[], pieces: Omit<Stroke, 'id'>[] = []): Op[] => [...deleteStrokesOps(ids), ...pieces.flatMap(p => addStrokeOps(p).ops)];
export function setSketchPagesOps(c: Collections, pid: string, pages: number): Op[] {
  const p = papersOf(c, pid);
  while (p.length < pages) p.push(p[p.length - 1] ?? 'dots'); // a new page takes the last page's paper
  return sketchDocOps(c, pid, pages, p);
}
/** Insert a page after `after` (0 = at the start); later strokes move down. */
export function insertPageOps(c: Collections, pid: string, after: number, paper?: PaperStyle): Op[] {
  const ops: Op[] = [];
  for (const st of strokesOf(c, pid, 'sketch')) if (st.page > after) ops.push({ op: 'set', col: 'inks', id: st.id, doc: { ...(c.inks![st.id] as object), page: st.page + 1 } });
  for (const it of itemsOf(c, pid, 'sketch')) if (it.page > after) ops.push({ op: 'set', col: 'inkitems', id: it.id, doc: { ...(c.inkitems![it.id] as object), page: it.page + 1 } });
  const p = papersOf(c, pid);
  p.splice(after, 0, paper ?? p[Math.max(0, after - 1)] ?? 'dots');
  return [...ops, ...sketchDocOps(c, pid, p.length, p)];
}
/** Remove a page: its strokes go, later pages move up by one. */
export function removeSketchPageOps(c: Collections, pid: string, page: number): Op[] {
  const ops: Op[] = [];
  for (const st of strokesOf(c, pid, 'sketch')) {
    if (st.page === page) ops.push({ op: 'del', col: 'inks', id: st.id });
    else if (st.page > page) ops.push({ op: 'set', col: 'inks', id: st.id, doc: { ...(c.inks![st.id] as object), page: st.page - 1 } });
  }
  const gone: string[] = [];
  for (const it of itemsOf(c, pid, 'sketch')) {
    if (it.page === page) gone.push(it.id);
    else if (it.page > page) ops.push({ op: 'set', col: 'inkitems', id: it.id, doc: { ...(c.inkitems![it.id] as object), page: it.page - 1 } });
  }
  ops.push(...deleteItemsOps(c, gone));
  const p = papersOf(c, pid);
  p.splice(page - 1, 1);
  return [...ops, ...sketchDocOps(c, pid, p.length, p)];
}
/** Swap page `page` with its neighbour (`dir` = -1 up, +1 down). */
export function movePageOps(c: Collections, pid: string, page: number, dir: -1 | 1): Op[] {
  const other = page + dir;
  const n = sketchPages(c, pid);
  if (other < 1 || other > n) return [];
  const ops: Op[] = [];
  for (const st of strokesOf(c, pid, 'sketch'))
    if (st.page === page || st.page === other) ops.push({ op: 'set', col: 'inks', id: st.id, doc: { ...(c.inks![st.id] as object), page: st.page === page ? other : page } });
  for (const it of itemsOf(c, pid, 'sketch'))
    if (it.page === page || it.page === other) ops.push({ op: 'set', col: 'inkitems', id: it.id, doc: { ...(c.inkitems![it.id] as object), page: it.page === page ? other : page } });
  const p = papersOf(c, pid);
  [p[page - 1], p[other - 1]] = [p[other - 1]!, p[page - 1]!];
  return [...ops, ...sketchDocOps(c, pid, n, p)];
}
export function setPaperOps(c: Collections, pid: string, page: number, paper: PaperStyle): Op[] {
  const p = papersOf(c, pid);
  if (page < 1 || page > p.length || p[page - 1] === paper) return [];
  p[page - 1] = paper;
  return sketchDocOps(c, pid, p.length, p);
}

// ---- text boxes and images on a page (2.13) -------------------------------------------------------------
/** Box in 0..1 of the page (x, w of the width; y, h of the height). Text `size` is px on a 600 px wide page. */
export type InkItem = { id: string; pid: string; where: 'pdf' | 'sketch'; page: number; kind: 'text' | 'image'; x: number; y: number; w: number; h: number; text?: string; color?: string; size?: number; media?: string };
export type NewItem = Omit<InkItem, 'id'>;

export function itemsOf(c: Collections, pid: string, where: 'pdf' | 'sketch', page?: number): InkItem[] {
  const out: InkItem[] = [];
  for (const [id, d] of Object.entries(c.inkitems ?? {})) if (d.pid === pid && d.where === where && (page === undefined || d.page === page)) out.push({ id, ...(d as Omit<InkItem, 'id'>) });
  return out;
}
const itemDoc = (it: NewItem | InkItem) => {
  const { id: _drop, ...d } = it as InkItem;
  void _drop;
  return { ...d, x: r4(d.x), y: r4(d.y), w: r4(d.w), h: r4(d.h) };
};
/** Delete items; an image's file goes to trash when no other item shows it. */
export function deleteItemsOps(c: Collections, ids: string[]): Op[] {
  const ops: Op[] = [];
  const gone = new Set(ids);
  for (const id of ids) {
    const d = c.inkitems?.[id];
    if (!d) continue;
    ops.push({ op: 'del', col: 'inkitems', id });
    const m = d.kind === 'image' && d.media ? String(d.media) : '';
    const shared = m && Object.entries(c.inkitems ?? {}).some(([k, o]) => !gone.has(k) && o.media === m);
    const md = m ? c.media?.[m] : undefined;
    if (md && !shared) {
      if (md.driveId && md.path) ops.push({ op: 'file', kind: 'trash', from: String(md.path), to: 'trash/' + String(md.path).split('/').pop(), driveId: String(md.driveId) });
      ops.push({ op: 'del', col: 'media', id: m });
    }
  }
  return ops;
}

/** A change from the lasso / text tool, as one undoable action. */
export type InkChange = { set?: Stroke[]; del?: string[]; add?: Omit<Stroke, 'id'>[]; setItems?: InkItem[]; delItems?: string[]; addItems?: NewItem[] };
export function changeOps(c: Collections, ch: InkChange): Op[] {
  const ops: Op[] = [];
  for (const s of ch.set ?? []) {
    const { id, ...d } = s;
    const doc: Record<string, unknown> = { ...(c.inks?.[id] ?? {}), ...d, pts: d.pts.map(r4) };
    ops.push({ op: 'set', col: 'inks', id, doc });
  }
  ops.push(...deleteStrokesOps(ch.del ?? []));
  for (const a of ch.add ?? []) ops.push(...addStrokeOps(a).ops);
  for (const it of ch.setItems ?? []) ops.push({ op: 'set', col: 'inkitems', id: it.id, doc: { ...(c.inkitems?.[it.id] ?? {}), ...itemDoc(it) } });
  ops.push(...deleteItemsOps(c, ch.delItems ?? []));
  for (const it of ch.addItems ?? []) ops.push({ op: 'set', col: 'inkitems', id: shortId('i'), doc: itemDoc(it) });
  return ops;
}

// ---- drawing ----------------------------------------------------------------------------------------------
// 2.13.1 (iPad feedback): less lag (lower streamline), smoother edges, and a gentler pressure curve so light
// Apple Pencil writing isn't hairline-thin and pressure noise doesn't make bumpy edges.
const PEN_FEEL: Record<PenKind | 'hl', { thinning: number; smoothing: number; streamline: number }> = {
  fountain: { thinning: 0.5, smoothing: 0.62, streamline: 0.22 }, // thicker with pressure
  ball: { thinning: 0.05, smoothing: 0.62, streamline: 0.22 }, // an even line
  pencil: { thinning: 0.25, smoothing: 0.55, streamline: 0.2 },
  hl: { thinning: 0, smoothing: 0.6, streamline: 0.3 },
};
/** Real pen pressure → width: light writing stays readable, hard pressing gets bolder, never extreme. */
export const pressureCurve = (p: number) => 0.2 + 0.8 * Math.pow(Math.min(1, Math.max(0, p)), 0.6);

/** A smooth curve through the sampled points (Catmull–Rom): the iPad reports fast writing as points a few px
 *  apart; joining them with straight lines gave corners. Points are [x, y, pressure] in px. */
export function curveThrough(pts: [number, number, number][], step = 1.5): [number, number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    out.push(p1);
    const n = Math.min(16, Math.floor(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** SVG path of a stroke at a given page size (perfect-freehand outline). */
export function strokePath(s: Pick<Stroke, 'pts' | 'size' | 'tool'> & { pen?: PenKind }, w: number, h: number): string {
  const pts: [number, number, number][] = [];
  let simulated = true;
  for (let i = 0; i + 1 < s.pts.length; i += 3) {
    const p = s.pts[i + 2] ?? 0.5;
    if (p !== 0.5) simulated = false;
    pts.push([s.pts[i]! * w, s.pts[i + 1]! * h, p]);
  }
  if (!simulated) for (const q of pts) q[2] = pressureCurve(q[2]);
  const size = s.size * (w / 600); // sizes are for a 600 px wide page; scale with zoom
  const feel = PEN_FEEL[s.tool === 'hl' ? 'hl' : (s.pen ?? 'fountain')];
  const outline = getStroke(curveThrough(pts), { size, ...feel, simulatePressure: simulated, last: true });
  if (!outline.length) return '';
  const d = outline.reduce((acc, [x0, y0], i, arr) => {
    const [x1, y1] = arr[(i + 1) % arr.length]!;
    acc.push(x0!.toFixed(2), y0!.toFixed(2), ((x0! + x1!) / 2).toFixed(2), ((y0! + y1!) / 2).toFixed(2));
    return acc;
  }, ['M', ...outline[0]!.map(n => n.toFixed(2)), 'Q'] as string[]);
  return d.join(' ') + ' Z';
}

/** strokePath, remembered per stroke (its points array) and size: a page redraws only what changed. */
const pathCache = new WeakMap<number[], { key: string; d: string }>();
export function cachedPath(s: Pick<Stroke, 'pts' | 'size' | 'tool'> & { pen?: PenKind }, w: number, h: number): string {
  const key = `${w}|${h}|${s.size}|${s.tool}|${s.pen ?? ''}`;
  const c = pathCache.get(s.pts);
  if (c && c.key === key) return c.d;
  const d = strokePath(s, w, h);
  pathCache.set(s.pts, { key, d });
  return d;
}

/** Distance² from (x, y) to the segment a–b. */
function segDist2(ax: number, ay: number, bx: number, by: number, x: number, y: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  const ex = ax + t * dx - x;
  const ey = ay + t * dy - y;
  return ex * ex + ey * ey;
}

/** Is page point (x, y) (0..1) within `r` (0..1) of the stroke's centre line? For the eraser. */
export function hits(s: Pick<Stroke, 'pts'>, x: number, y: number, r: number): boolean {
  const p = s.pts;
  if (p.length >= 2 && p.length < 6) return (p[0]! - x) ** 2 + (p[1]! - y) ** 2 <= r * r;
  for (let i = 3; i + 1 < p.length; i += 3) if (segDist2(p[i - 3]!, p[i - 2]!, p[i]!, p[i + 1]!, x, y) <= r * r) return true;
  return false;
}

/** Points no further apart than `step` (adds points along long segments, keeps the rest). */
function densify(pts: number[], step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < pts.length; i += 3) {
    if (i >= 3) {
      const [ax, ay, ap] = [pts[i - 3]!, pts[i - 2]!, pts[i - 1] ?? 0.5];
      const [bx, by, bp] = [pts[i]!, pts[i + 1]!, pts[i + 2] ?? 0.5];
      const n = Math.floor(Math.hypot(bx - ax, by - ay) / step);
      for (let k = 1; k <= n; k++) {
        const t = k / (n + 1);
        out.push(r4(ax + (bx - ax) * t), r4(ay + (by - ay) * t), r4(ap + (bp - ap) * t));
      }
    }
    out.push(pts[i]!, pts[i + 1]!, pts[i + 2] ?? 0.5);
  }
  return out;
}

/** Partial eraser: the pieces of a stroke left after rubbing out a circle (each piece ≥ 2 points). */
export function eraseSplit(pts: number[], x: number, y: number, r: number): number[][] {
  if (!hits({ pts }, x, y, r)) return [pts];
  pts = densify(pts, r / 2); // so a long segment through the circle is cut, not jumped
  const pieces: number[][] = [];
  let cur: number[] = [];
  for (let i = 0; i + 1 < pts.length; i += 3) {
    const dx = pts[i]! - x;
    const dy = pts[i + 1]! - y;
    if (dx * dx + dy * dy <= r * r) {
      if (cur.length >= 6) pieces.push(cur);
      cur = [];
    } else cur.push(pts[i]!, pts[i + 1]!, pts[i + 2] ?? 0.5);
  }
  if (cur.length >= 6) pieces.push(cur);
  return pieces;
}

/** A straight line from the first to the last point, with points every ~0.5 % of the page (so the eraser finds it). */
export function straighten(pts: number[]): number[] {
  if (pts.length < 6) return pts;
  const [x0, y0] = [pts[0]!, pts[1]!];
  const [x1, y1] = [pts[pts.length - 3]!, pts[pts.length - 2]!];
  let p = 0;
  for (let i = 2; i < pts.length; i += 3) p += pts[i]!;
  const pressure = r4(p / (pts.length / 3));
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.005) + 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, pressure);
  }
  return out;
}

/** Length of a stroke's centre line (page units). */
export function strokeLength(pts: number[]): number {
  let d = 0;
  for (let i = 3; i + 1 < pts.length; i += 3) d += Math.hypot(pts[i]! - pts[i - 3]!, pts[i + 1]! - pts[i - 2]!);
  return d;
}
