// Highlights: annotations/{annId} = {pid, page, rects:[[x,y,w,h] 0..1 of the page], quote, color, comment, created, updated,
//   style?: highlight (default) | underline | strike | note}. A note is a comment pinned at rects[0]'s x, y (2.4).
import type { Op } from '../../core/engine';
import { shortId } from '../../core/ids';
import { toPaper } from '../../core/model';
import type { Collections } from '../../core/schemas';

export const ANN_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;
export type Rect = [number, number, number, number];
export type AnnStyle = 'highlight' | 'underline' | 'strike' | 'note';
export type Ann = { id: string; pid: string; page: number; rects: Rect[]; quote: string; color: string; comment: string; created: string; updated: string; style?: AnnStyle };

export function annotationsOf(c: Collections, pid: string): Ann[] {
  return Object.entries(c.annotations ?? {})
    .filter(([, a]) => a.pid === pid)
    .map(([id, a]) => ({ id, ...(a as Omit<Ann, 'id'>) }))
    .sort((a, b) => a.page - b.page || (a.rects[0]?.[1] ?? 0) - (b.rects[0]?.[1] ?? 0));
}

/** Merge client rects on the same line, normalise to the page box (0..1). */
export function normaliseRects(rects: { left: number; top: number; width: number; height: number }[], page: { left: number; top: number; width: number; height: number }): Rect[] {
  const out: Rect[] = [];
  const sorted = rects.filter(r => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top || a.left - b.left);
  for (const r of sorted) {
    const x = (r.left - page.left) / page.width;
    const y = (r.top - page.top) / page.height;
    const w = r.width / page.width;
    const h = r.height / page.height;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - y) < h * 0.5 && x <= last[0] + last[2] + 0.01) {
      const right = Math.max(last[0] + last[2], x + w);
      last[0] = Math.min(last[0], x);
      last[2] = right - last[0];
      last[3] = Math.max(last[3], h);
    } else out.push([x, y, w, h]);
  }
  return out.map(r => r.map(v => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000) as Rect);
}

export function addAnnOps(pid: string, page: number, rects: Rect[], quote: string, color: string, style: Exclude<AnnStyle, 'note'> = 'highlight'): { id: string; ops: Op[] } {
  const now = new Date().toISOString();
  const id = shortId('a');
  return { id, ops: [{ op: 'set', col: 'annotations', id, doc: { pid, page, rects, quote: quote.replace(/\s+/g, ' ').trim(), color, comment: '', created: now, updated: now, ...(style !== 'highlight' ? { style } : {}) } }] };
}
/** A comment pinned on the page at (x, y) (0..1). */
export function addNoteOps(pid: string, page: number, x: number, y: number, color = 'orange'): { id: string; ops: Op[] } {
  const now = new Date().toISOString();
  const id = shortId('a');
  const r4 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
  return { id, ops: [{ op: 'set', col: 'annotations', id, doc: { pid, page, rects: [[r4(x), r4(y), 0, 0]], quote: '', color, comment: '', created: now, updated: now, style: 'note' } }] };
}
export const updateAnnOps = (c: Collections, id: string, patch: Partial<Ann>): Op[] => {
  const a = c.annotations?.[id];
  if (!a) return [];
  return [{ op: 'set', col: 'annotations', id, doc: { ...a, ...patch, updated: new Date().toISOString() } }];
};
export const deleteAnnOps = (c: Collections, id: string): Op[] => (c.annotations?.[id] ? [{ op: 'del', col: 'annotations', id }] : []);

/** Highlights as Markdown (comments are already Markdown + LaTeX). */
export function annotationsMarkdown(c: Collections, pid: string): string {
  const p = c.papers?.[pid] ? toPaper(pid, c.papers[pid]!) : null;
  const anns = annotationsOf(c, pid);
  const head = `# Highlights: ${p?.title ?? pid}\n\n${[p?.date, p?.venue, p?.doi ? 'https://doi.org/' + p.doi : ''].filter(Boolean).join(' · ')}\n`;
  const body = anns.map(a => `\n- **p. ${a.page}** (${a.style && a.style !== 'highlight' ? a.style : a.color})${a.quote ? ` > ${a.quote}` : ''}` + (a.comment.trim() ? `\n  ${a.comment.trim().replace(/\n/g, '\n  ')}` : '')).join('\n');
  return head + (anns.length ? body : '\n_No highlights._') + '\n';
}
