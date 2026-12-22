// Paper marks: reading status, 1–5 star relevance and flags. Collection `marks/{paperId}` (synced, undoable);
// the steps and flags are per database in settings/db.marks (defaults below).
// Personal marks (2.7, opt-in per database: settings/db.marks.personal): each person's marks live in
// `pmarks/{paperId}|{email}` = {pid, who, status?, stars?, flags?}. Until a person sets their own, they see the shared mark.
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';
import { setSettingOps } from '../list/ops';

export type MarkDef = { id: string; name: string; color: number | string };
export type MarksConfig = { statuses: MarkDef[]; flags: MarkDef[]; personal?: boolean };
export type Mark = { status?: string; stars?: number; flags?: string[] };

export const DEFAULT_MARKS: MarksConfig = {
  statuses: [
    { id: 'toread', name: 'To read', color: 0 },
    { id: 'reading', name: 'Reading', color: 2 },
    { id: 'read', name: 'Read', color: 1 },
    { id: 'cited', name: 'Cited', color: 3 },
  ],
  flags: [
    { id: 'important', name: 'Important', color: 4 },
    { id: 'mustcite', name: 'Must cite', color: 3 },
    { id: 'revisit', name: 'Revisit', color: 5 },
  ],
};

export function marksConfig(c: Collections): MarksConfig {
  const m = (c.settings?.db as Record<string, unknown> | undefined)?.marks as Partial<MarksConfig> | undefined;
  return {
    statuses: Array.isArray(m?.statuses) ? m.statuses : DEFAULT_MARKS.statuses,
    flags: Array.isArray(m?.flags) ? m.flags : DEFAULT_MARKS.flags,
    ...(m?.personal === true ? { personal: true } : {}),
  };
}
export function setMarksConfigOps(c: Collections, cfg: MarksConfig): Op[] {
  return setSettingOps(c, { marks: cfg });
}
export const newMarkDef = (name: string, color: number): MarkDef => ({ id: shortId('m'), name: name.trim().slice(0, 30), color });

const clean = (d: Record<string, unknown> | undefined): Mark => {
  const m = d as Mark | undefined;
  return { ...(m?.status ? { status: m.status } : {}), ...(m?.stars ? { stars: m.stars } : {}), ...(m?.flags?.length ? { flags: m.flags } : {}) };
};
export const pmarkId = (pid: string, who: string) => `${pid}|${who}`;
/** Personal marks are on and we know who is signed in. */
export const isPersonal = (c: Collections, me?: string | null): me is string => !!me && marksConfig(c).personal === true;

/** The mark shown to `me`: their own in personal mode (else the shared one). */
export function markOf(c: Collections, pid: string, me?: string | null): Mark {
  if (isPersonal(c, me)) {
    const own = c.pmarks?.[pmarkId(pid, me)];
    if (own) return clean(own);
  }
  return clean(c.marks?.[pid]);
}

/** Other people's own marks on a paper (personal mode), newest data as stored. */
export function othersMarks(c: Collections, pid: string, me?: string | null): { who: string; mark: Mark }[] {
  const out: { who: string; mark: Mark }[] = [];
  for (const d of Object.values(c.pmarks ?? {})) {
    if (d.pid !== pid || !d.who || d.who === me) continue;
    const mark = clean(d);
    if (mark.status || mark.stars || mark.flags) out.push({ who: String(d.who), mark });
  }
  return out.sort((a, b) => a.who.localeCompare(b.who));
}

/** Change a paper's marks; an empty mark is removed. One op (safe to combine with others for other papers).
 *  In personal mode the change goes to `me`'s own mark (kept even when empty, so a cleared mark stays cleared). */
export function setMarkOps(c: Collections, pid: string, patch: Mark, me?: string | null): Op[] {
  if (!c.papers?.[pid]) return [];
  const personal = isPersonal(c, me);
  const cur = (personal ? markOf(c, pid, me) : (c.marks?.[pid] ?? {})) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...cur, ...patch };
  for (const k of ['status', 'stars', 'flags'] as const) {
    const v = next[k];
    if (v === undefined || v === '' || v === 0 || (Array.isArray(v) && !v.length)) delete next[k];
  }
  if (personal) {
    const id = pmarkId(pid, me);
    if (c.pmarks?.[id] && JSON.stringify(next) === JSON.stringify(cur)) return [];
    return [{ op: 'set', col: 'pmarks', id, doc: { pid, who: me, ...next } }];
  }
  if (JSON.stringify(next) === JSON.stringify(cur)) return [];
  return Object.keys(next).length ? [{ op: 'set', col: 'marks', id: pid, doc: next }] : c.marks?.[pid] ? [{ op: 'del', col: 'marks', id: pid }] : [];
}
export const toggleFlag = (m: Mark, id: string): string[] => ((m.flags ?? []).includes(id) ? (m.flags ?? []).filter(f => f !== id) : [...(m.flags ?? []), id]);
/** Next status in the steps (after the last: none). */
export function nextStatus(cfg: MarksConfig, cur?: string): string {
  const i = cfg.statuses.findIndex(s => s.id === cur);
  return cfg.statuses[i + 1]?.id ?? '';
}
