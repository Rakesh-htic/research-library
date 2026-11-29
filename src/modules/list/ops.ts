// Write helpers: they only BUILD ops; callers pass them to engine.apply (one undoable action).
import type { Op } from '../../core/engine';
import { paperRef, paperTags, toPaper } from '../../core/model';
import { shortId } from '../../core/ids';
import { trashPdfOps } from '../pdf/files';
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
  for (const col of ['excluded', 'papertags', 'notes', 'colvals', 'papers'])
    if (c[col]?.[pid]) ops.push({ op: 'del', col, id: pid });
  for (const [aid, a] of Object.entries(c.annotations ?? {})) if (a.pid === pid) ops.push({ op: 'del', col: 'annotations', id: aid });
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
  return { id, ops: [{ op: 'set', col: 'tagdefs', id, doc: { name: clean, color: Object.keys(c.tagdefs ?? {}).length % NCOL } }] };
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
export function recolorTagOps(c: Collections, tid: string, color: number): Op[] {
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
