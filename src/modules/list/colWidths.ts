// Table column widths: drag a header edge to resize; saved in settings/db.colWidths (synced). Double-click resets.
import type { ColDef } from '../../core/model';
import type { Collections } from '../../core/schemas';
import { setSettingOps } from './ops';
import type { Op } from '../../core/engine';

export const MIN_W = 60;
const DEFAULTS: Record<string, number> = { tick: 52, n: 44, date: 110, title: 340, venue: 180, ref: 170, tags: 210, notes: 300 };
const colDefault = (d: ColDef) => (d.type === 'text' || d.type === 'template' ? 220 : 150);

export function savedWidths(c: Collections): Record<string, number> {
  const w = (c.settings?.db as Record<string, unknown> | undefined)?.colWidths;
  return w && typeof w === 'object' ? (w as Record<string, number>) : {};
}

/** Width of every column, in table order (keys: tick, n, date, title, venue, ref, tags, c:<id>, notes). */
export function widthsOf(c: Collections, cols: ColDef[], draft: Record<string, number> = {}): [string, number][] {
  const saved = savedWidths(c);
  const keys = ['tick', 'n', 'date', 'title', 'venue', 'ref', 'tags', ...cols.map(d => 'c:' + d.id), 'notes'];
  return keys.map(k => {
    const d = k.startsWith('c:') ? cols.find(x => 'c:' + x.id === k) : undefined;
    const w = draft[k] ?? saved[k] ?? (d ? colDefault(d) : DEFAULTS[k]!);
    return [k, Math.max(k === 'tick' || k === 'n' ? 36 : MIN_W, Math.round(w))];
  });
}

/** Save one width (or reset it with null). */
export function setWidthOps(c: Collections, key: string, w: number | null): Op[] {
  const next = { ...savedWidths(c) };
  if (w == null) delete next[key];
  else next[key] = Math.max(MIN_W, Math.round(w));
  return setSettingOps(c, { colWidths: next });
}
