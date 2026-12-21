// Table columns: widths (drag a header edge; settings/db.colWidths) and which built-in columns are shown
// (View ▾; settings/db.hiddenCols). Both synced. My columns use their own `hidden` flag.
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

/** Built-in columns that can be hidden (Title always shows). */
export const BUILTIN_COLS: { key: string; label: string }[] = [
  { key: 'n', label: '#' },
  { key: 'date', label: 'Date' },
  { key: 'venue', label: 'Venue' },
  { key: 'ref', label: 'DOI / arXiv / ID' },
  { key: 'tags', label: 'Tags' },
  { key: 'notes', label: 'My notes' },
];
export function hiddenCols(c: Collections): Set<string> {
  const h = (c.settings?.db as Record<string, unknown> | undefined)?.hiddenCols;
  return new Set(Array.isArray(h) ? (h as string[]) : []);
}
export function setHiddenColOps(c: Collections, key: string, hidden: boolean): Op[] {
  const h = hiddenCols(c);
  if (hidden) h.add(key);
  else h.delete(key);
  return setSettingOps(c, { hiddenCols: [...h] });
}

/** Width of every shown column, in table order (keys: tick, n, date, title, venue, ref, tags, c:<id>, notes). */
export function widthsOf(c: Collections, cols: ColDef[], draft: Record<string, number> = {}, extra: { key: string; width: number }[] = []): [string, number][] {
  const saved = savedWidths(c);
  const hide = hiddenCols(c);
  const keys = ['tick', 'n', 'date', 'title', ...extra.map(e => e.key), 'venue', 'ref', 'tags', ...cols.map(d => 'c:' + d.id), 'notes'].filter(k => !hide.has(k));
  const extraW = Object.fromEntries(extra.map(e => [e.key, e.width]));
  return keys.map(k => {
    const d = k.startsWith('c:') ? cols.find(x => 'c:' + x.id === k) : undefined;
    const w = draft[k] ?? saved[k] ?? (d ? colDefault(d) : (extraW[k] ?? DEFAULTS[k]!));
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
