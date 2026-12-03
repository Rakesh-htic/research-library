// Recently opened / read / edited papers, per database. Kept in recent.json next to the database
// (synced to Drive, NOT in the history) and in this browser for instant start. Newest 300 kept.
import { create } from 'zustand';
import type { Activity } from '../../core/activity';
import type { DbSession } from '../../core/sync';

export type RecentItem = { t: string; what: Activity; opened?: string; read?: string; edited?: string };
export type RecentDoc = { schema: 'rl-recent'; version: 1; items: Record<string, RecentItem> };
const KEEP = 300;
const local = (dbId: string) => 'rl-recent:' + dbId;

/** Merge two lists: per paper, the newest time of each kind wins. */
export function mergeRecent(a: Record<string, RecentItem>, b: Record<string, RecentItem>): Record<string, RecentItem> {
  const out: Record<string, RecentItem> = { ...a };
  for (const [pid, y] of Object.entries(b)) {
    const x = out[pid];
    if (!x) {
      out[pid] = y;
      continue;
    }
    const m: RecentItem = x.t >= y.t ? { ...x } : { ...y };
    for (const k of ['opened', 'read', 'edited'] as const) {
      const v = [x[k], y[k]].filter(Boolean).sort().pop();
      if (v) m[k] = v;
    }
    out[pid] = m;
  }
  return trim(out);
}
export function trim(items: Record<string, RecentItem>): Record<string, RecentItem> {
  const e = Object.entries(items);
  if (e.length <= KEEP) return items;
  return Object.fromEntries(e.sort((x, y) => (x[1].t < y[1].t ? 1 : -1)).slice(0, KEEP));
}
export function touched(items: Record<string, RecentItem>, pid: string, what: Activity, now = new Date().toISOString()): Record<string, RecentItem> {
  return trim({ ...items, [pid]: { ...(items[pid] ?? {}), t: now, what, [what]: now } });
}

type State = { dbId: string; items: Record<string, RecentItem> };
export const useRecent = create<State>(() => ({ dbId: '', items: {} }));

let session: DbSession | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function readLocal(dbId: string): Record<string, RecentItem> {
  try {
    return (JSON.parse(localStorage.getItem(local(dbId)) ?? '{}') as Record<string, RecentItem>) ?? {};
  } catch {
    return {};
  }
}
function saveLocal(dbId: string, items: Record<string, RecentItem>) {
  try {
    localStorage.setItem(local(dbId), JSON.stringify(items));
  } catch {
    /* private mode */
  }
}

/** Database opened: show this browser's list at once, then merge Drive's. */
export async function startRecent(s: DbSession) {
  session = s;
  const dbId = s.info.dbId;
  useRecent.setState({ dbId, items: readLocal(dbId) });
  try {
    const doc = (await s.readSide('recent.json')) as RecentDoc | null;
    if (session !== s) return;
    const items = mergeRecent(useRecent.getState().items, doc?.items ?? {});
    useRecent.setState({ items });
    saveLocal(dbId, items);
  } catch {
    /* offline / paused: local list only; pushed on the next touch */
  }
}

/** Record activity; written to Drive after 5 s (one small file write, no history entry). */
export function touch(pid: string, what: Activity) {
  const s = session;
  if (!s || !s.engine.collections.papers?.[pid]) return;
  const dbId = s.info.dbId;
  const items = touched(useRecent.getState().items, pid, what);
  useRecent.setState({ items });
  saveLocal(dbId, items);
  clearTimeout(timer);
  timer = setTimeout(() => void push(s), 5000);
}
async function push(s: DbSession) {
  try {
    const remote = ((await s.readSide('recent.json')) as RecentDoc | null)?.items ?? {};
    const items = mergeRecent(useRecent.getState().items, remote);
    await s.writeSide('recent.json', { schema: 'rl-recent', version: 1, items } satisfies RecentDoc);
  } catch {
    /* try again on the next touch */
  }
}
