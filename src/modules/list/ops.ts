// Write helpers: they only BUILD ops; callers pass them to engine.apply (one undoable action).
import type { Op } from '../../core/engine';
import { paperRef, paperTags, tagDefs, toPaper } from '../../core/model';
import { shortId } from '../../core/ids';
import { trashPdfOps } from '../pdf/files';
import { deleteMediaOps } from '../media/media';
import type { Collections } from '../../core/schemas';

export const NCOL = 8;

/** Tick → Not required. */
export function tickOps(c: Collections, pids: string[]): Op[] {
  return pids
    .filter(pid => c.papers?.[pid] && !c.excluded?.[pid])
    .map(pid => {
      const p = toPaper(pid, c.papers![pid]!);
      return { op: 'set', col: 'excluded', id: pid, doc: { title: p.title, date: p.date, ref: paperRef(p) } };
    });
}
/** Untick → back to the list. */
export function untickOps(c: Collections, pids: string[]): Op[] {
  return pids.filter(pid => c.excluded?.[pid]).map(pid => ({ op: 'del', col: 'excluded', id: pid }));
}

/** Delete papers: paper + tags + notes + column values + highlights + PDF, one undoable action. Trash keeps them. */
export function deletePapersOps(c: Collections, pids: string[]): Op[] {
  return pids.flatMap(pid => deleteForGoodOps(c, pid));
}

/** Delete one paper (any paper): paper + tick + tags + notes + column values + highlights + PDF (to trash). */
export function deleteForGoodOps(c: Collections, pid: string): Op[] {
  const ops: Op[] = [...trashPdfOps(c, pid)]; // the PDF goes to trash/ (until Empty trash)
  for (const col of ['excluded', 'papertags', 'notes', 'colvals', 'marks', 'sketches', 'papers'])
    if (c[col]?.[pid]) ops.push({ op: 'del', col, id: pid });
  for (const col of ['annotations', 'inks', 'pmarks', 'inkitems']) for (const [aid, a] of Object.entries(c[col] ?? {})) if (a.pid === pid) ops.push({ op: 'del', col, id: aid });
  for (const [mid, m] of Object.entries(c.media ?? {})) if (m.pid === pid) ops.push(...deleteMediaOps(c, mid));
  return ops;
}

export function tagByName(c: Collections, name: string): string | null {
  const n = name.trim().toLowerCase();
  for (const [id, d] of Object.entries(c.tagdefs ?? {})) if (String(d.name).toLowerCase() === n) return id;
  return null;
}
/** Find a tag by name or create it (next of the 8 colours). */
export function ensureTagOps(c: Collections, name: string): { id: string | null; ops: Op[] } {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!clean) return { id: null, ops: [] };
  const ex = tagByName(c, clean);
  if (ex) return { id: ex, ops: [] };
  const id = shortId('t');
  // arranged tags: a new one goes to the end
  const orders = Object.values(c.tagdefs ?? {}).map(d => d.order).filter((o): o is number => typeof o === 'number');
  const order = orders.length ? { order: Math.max(...orders) + 1 } : {};
  return { id, ops: [{ op: 'set', col: 'tagdefs', id, doc: { name: clean, color: Object.keys(c.tagdefs ?? {}).length % NCOL, ...order } }] };
}
export function addTagOps(c: Collections, pids: string[], tid: string): Op[] {
  const ops: Op[] = [];
  for (const pid of pids) {
    const cur = paperTags(c, pid);
    if (cur.includes(tid)) continue;
    ops.push({ op: 'set', col: 'papertags', id: pid, doc: { ...(c.papertags?.[pid] ?? {}), tags: [...cur, tid] } });
  }
  return ops;
}
export function removeTagOps(c: Collections, pid: string, tid: string): Op[] {
  const left = paperTags(c, pid).filter(t => t !== tid);
  if (left.length === paperTags(c, pid).length) return [];
  return left.length ? [{ op: 'set', col: 'papertags', id: pid, doc: { ...(c.papertags?.[pid] ?? {}), tags: left } }] : [{ op: 'del', col: 'papertags', id: pid }];
}
/** Remove a tag from a paper; when no paper uses it any more, the tag itself goes too (typo clean-up). */
export function removeTagCleanOps(c: Collections, pid: string, tid: string): Op[] {
  const ops = removeTagOps(c, pid, tid);
  if (ops.length && tagUsage(c, tid) <= 1 && c.tagdefs?.[tid]) ops.push({ op: 'del', col: 'tagdefs', id: tid });
  return ops;
}
/** Tags no paper uses. */
export const unusedTags = (c: Collections): string[] => Object.keys(c.tagdefs ?? {}).filter(tid => tagUsage(c, tid) === 0);
/** Set the order of all tags (drag in Tags ▾): one action. */
export function reorderTagsOps(c: Collections, ids: string[]): Op[] {
  return ids.flatMap((id, i) => (c.tagdefs?.[id] && c.tagdefs[id].order !== i + 1 ? [{ op: 'set' as const, col: 'tagdefs', id, doc: { ...c.tagdefs[id], order: i + 1 } }] : []));
}
/** A paper's tags in the user's tag order. */
export function orderedPaperTags(c: Collections, pid: string): string[] {
  const rank = new Map(tagDefs(c).map((t, i) => [t.id, i]));
  return paperTags(c, pid)
    .slice()
    .sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
}

export function tagUsage(c: Collections, tid: string): number {
  let n = 0;
  for (const d of Object.values(c.papertags ?? {})) if (Array.isArray(d.tags) && d.tags.includes(tid)) n++;
  return n;
}
export function renameTagOps(c: Collections, tid: string, name: string): Op[] {
  const d = c.tagdefs?.[tid];
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!d || !clean || clean === d.name) return [];
  const other = tagByName(c, clean);
  if (other && other !== tid) throw new Error(`A tag named “${clean}” already exists`);
  return [{ op: 'set', col: 'tagdefs', id: tid, doc: { ...d, name: clean } }];
}
export function recolorTagOps(c: Collections, tid: string, color: number | string): Op[] {
  const d = c.tagdefs?.[tid];
  return d && d.color !== color ? [{ op: 'set', col: 'tagdefs', id: tid, doc: { ...d, color } }] : [];
}
/** Delete a tag and remove it from every paper (one action). */
export function deleteTagOps(c: Collections, tid: string): Op[] {
  const ops: Op[] = [];
  for (const pid of Object.keys(c.papertags ?? {})) ops.push(...removeTagOps(c, pid, tid));
  if (c.tagdefs?.[tid]) ops.push({ op: 'del', col: 'tagdefs', id: tid });
  return ops;
}

// ---------- per-database settings (settings/db) ----------
export type DbSettingsDoc = { rowsPerPage: number; [k: string]: unknown };
export function dbSettings(c: Collections): DbSettingsDoc {
  const d = (c.settings?.db ?? {}) as Record<string, unknown>;
  return { ...d, rowsPerPage: typeof d.rowsPerPage === 'number' && d.rowsPerPage > 0 ? d.rowsPerPage : 100 };
}
export function setSettingOps(c: Collections, patch: Record<string, unknown>): Op[] {
  return [{ op: 'set', col: 'settings', id: 'db', doc: { ...(c.settings?.db ?? {}), ...patch } }];
}
