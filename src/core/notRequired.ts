// "Not required" (the old tick, collection `excluded`) is now a normal tag. Saved ticks are turned into that tag:
// in a live database on open (one undoable action), and in every import bundle (planMerge).
import type { Op } from './engine';
import type { Collections } from './schemas';

export const NOT_REQUIRED = 'Not required';

const findTag = (c: Collections) => Object.entries(c.tagdefs ?? {}).find(([, d]) => String(d.name).toLowerCase() === NOT_REQUIRED.toLowerCase())?.[0];

/** Ops that move every tick of a live database to the tag (empty when there are none). */
export function excludedToTagOps(c: Collections, newId: () => string): Op[] {
  const pids = Object.keys(c.excluded ?? {});
  if (!pids.length) return [];
  const ops: Op[] = [];
  let tid = findTag(c);
  if (!tid) {
    tid = newId();
    ops.push({ op: 'set', col: 'tagdefs', id: tid, doc: { name: NOT_REQUIRED, color: 7 } });
  }
  for (const pid of pids) {
    if (c.papers?.[pid]) {
      const cur = (c.papertags?.[pid]?.tags as string[] | undefined) ?? [];
      if (!cur.includes(tid)) ops.push({ op: 'set', col: 'papertags', id: pid, doc: { ...(c.papertags?.[pid] ?? {}), tags: [...cur, tid] } });
    }
    ops.push({ op: 'del', col: 'excluded', id: pid });
  }
  return ops;
}

/** The same for an import bundle's collections (returns a copy; no `excluded` left). */
export function excludedToTag(c: Collections): Collections {
  const pids = Object.keys(c.excluded ?? {});
  if (!pids.length) return c;
  const out: Collections = { ...c, tagdefs: { ...(c.tagdefs ?? {}) }, papertags: { ...(c.papertags ?? {}) } };
  delete out.excluded;
  let tid = findTag(out);
  if (!tid) {
    tid = '__notrequired';
    out.tagdefs![tid] = { name: NOT_REQUIRED, color: 7 };
  }
  for (const pid of pids) {
    const cur = (out.papertags![pid]?.tags as string[] | undefined) ?? [];
    if (!cur.includes(tid)) out.papertags![pid] = { ...(out.papertags![pid] ?? {}), tags: [...cur, tid] };
  }
  return out;
}
