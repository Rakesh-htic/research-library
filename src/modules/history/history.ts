// History + Trash, ported from the desktop app (library.js acts()/trash()/restore()/emptyTrash(),
// app_shell evText()). Pure functions over the event list.
import type { Op } from '../../core/engine';
import type { By, Collections, DocEvent, FileEvent, RLEvent } from '../../core/schemas';

export type Act = { act: string; t: string; by: By; label: string; ref: string; events: (DocEvent | FileEvent)[]; who?: string };

const short = (s: string) => (s.length > 70 ? s.slice(0, 68) + '…' : s);
const base = (p?: string) => String(p ?? '').split('/').pop() ?? '';

/** Title for an event: the doc's own title/name, else the paper's title. */
export function evTitle(e: DocEvent, c: Collections): string {
  const d = (e.after ?? e.before ?? {});
  const own = d.title ?? d.name ?? (d.row as unknown[] | undefined)?.[2];
  if (own) return String(own);
  const pid = ['annotations', 'pmarks', 'inks', 'inkitems', 'media'].includes(e.col) ? String(d.pid ?? '') : e.docId;
  const p = c.papers?.[pid];
  return p?.title ? String(p.title) : e.docId;
}

export function evText(e: DocEvent | FileEvent, c: Collections): string {
  if (e.op === 'file')
    return ({ upload: 'Uploaded PDF', copy: 'Copied PDF into library', move: 'Moved/renamed file', rename: 'Renamed file', trash: 'Moved file to trash' }[e.kind as string] ?? 'File') + ': ' + base(e.to || e.from);
  const t = '“' + short(evTitle(e, c)) + '”';
  const isNew = e.before == null;
  const gone = e.after == null;
  const v = (a: string, b: string, x: string) => (isNew ? a : gone ? b : x);
  switch (e.col) {
    case 'excluded':
      return (gone ? 'Back to list: ' : 'Not required: ') + t;
    case 'notes':
      return v('New note on ', 'Deleted note on ', 'Edited note on ') + t;
    case 'papertags':
      return 'Tags changed on ' + t;
    case 'tagdefs':
      return v('Created tag ', 'Deleted tag ', 'Changed tag ') + t;
    case 'coldefs':
      return v('Created column ', 'Deleted column ', 'Changed column ') + t;
    case 'colvals':
      return 'Column values on ' + t;
    case 'papers':
    case 'added':
      return v('Added paper ', 'Removed paper ', 'Edited paper ') + t;
    case 'files':
      return v('PDF attached to ', 'PDF removed from ', 'PDF updated for ') + t;
    case 'annotations':
      return v('Highlight on ', 'Deleted highlight on ', 'Edited highlight on ') + t;
    case 'marks':
    case 'pmarks':
      return 'Marks on ' + t;
    case 'inks':
    case 'inkitems':
    case 'sketches':
      return 'Pen notes on ' + t;
    case 'settings':
      return 'Changed settings';
    case 'stickies':
      return v('New sticky note', 'Deleted sticky note', 'Edited sticky note');
    case 'conflicts':
      return v('Sync conflict on ', 'Resolved conflict on ', 'Conflict on ') + t;
    case 'autotagdefs':
      return v('Added auto tag ', 'Removed auto tag ', 'Changed auto tag ') + t;
    default:
      return `${e.op} ${e.col} ${t}`;
  }
}

const WHO: Record<string, string> = { user: 'you', undo: 'undo', redo: 'redo', restore: 'restore', revert: 'revert', import: 'import', ai: 'AI' };
export const who = (by: string) => WHO[by] ?? by;
/** Who did it: 'you', or another person's name (shared databases), or undo / import / … */
export function whoLabel(a: Pick<Act, 'by' | 'who'>, me: string | null | undefined): string {
  if (a.who && me && a.who.toLowerCase() !== me.toLowerCase()) {
    const name = a.who.split('@')[0]!.replace(/[._]+/g, ' ');
    return a.by === 'user' ? name : `${name} · ${who(a.by)}`;
  }
  return who(a.by);
}

// most meaningful event first (desktop RANK)
const RANK: Record<string, number> = { added: 0, papers: 0, files: 1, tagdefs: 1, coldefs: 1, notes: 2, excluded: 3, colvals: 4, papertags: 5 };
const rank = (e: DocEvent | FileEvent) => (e.op === 'file' ? 1 : (RANK[e.col] ?? 6));

/** Group events into actions, newest first. Purge lines are not shown. */
export function actsOf(events: RLEvent[]): Act[] {
  const by = new Map<string, Act>();
  for (const e of events) {
    if (e.op === 'purge') continue;
    let a = by.get(e.act);
    const w = (e as { who?: unknown }).who;
    if (!a) by.set(e.act, (a = { act: e.act, t: e.t, by: e.by, label: e.label ?? '', ref: e.ref ?? '', events: [], ...(typeof w === 'string' ? { who: w } : {}) }));
    a.events.push(e);
    if (e.t > a.t) a.t = e.t;
  }
  const out = [...by.values()].sort((x, y) => (x.t < y.t ? 1 : x.t > y.t ? -1 : 0));
  for (const a of out) a.events.sort((x, y) => rank(x) - rank(y));
  return out;
}

/** "Label: first event (+n more)" like the desktop summary line. */
export function actSummary(a: Act, c: Collections): string {
  const first = a.label && !/^(Undo|Redo|Revert|Restore)/.test(a.label) ? a.label + ': ' : '';
  return first + (a.events[0] ? evText(a.events[0], c) : '');
}

export function purgedActs(events: RLEvent[]): Set<string> {
  const s = new Set<string>();
  for (const e of events) if (e.op === 'purge') e.acts.forEach(a => s.add(a));
  return s;
}

/** Trash: deletions whose doc is still gone (and trashed PDFs), newest first, latest deletion per doc. */
export function trashOf(events: RLEvent[], c: Collections): Act[] {
  const purged = purgedActs(events);
  const restoredFrom = new Set<string>(); // trashed file paths moved back later
  for (const e of events) if (e.op === 'file' && e.kind === 'move' && e.from) restoredFrom.add(e.from);
  const lost = (e: RLEvent) =>
    (e.op === 'del' && e.before != null && c[e.col]?.[e.docId] == null) || (e.op === 'file' && e.kind === 'trash' && !!e.to && !restoredFrom.has(e.to));
  const acts = actsOf(events.filter(e => !purged.has(e.act) && lost(e)));
  const seen = new Set<string>();
  for (const a of acts)
    a.events = a.events.filter(e => {
      const k = e.op === 'file' ? 'f:' + e.to : e.col + '/' + e.docId;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return acts.filter(a => a.events.length);
}

/** Restore one trash entry: put back every deleted doc that is still gone. */
export function restoreOps(a: Act, c: Collections): Op[] {
  const ops: Op[] = [];
  for (const e of a.events) {
    if (e.op === 'del' && e.before != null && c[e.col]?.[e.docId] == null) ops.push({ op: 'set', col: e.col, id: e.docId, doc: e.before });
    if (e.op === 'file' && e.kind === 'trash' && e.to && e.from) ops.push({ op: 'file', kind: 'move', from: e.to, to: e.from, ...(e.driveId ? { driveId: e.driveId } : {}) });
  }
  return ops;
}

/** Replace the current data with a backup's (one undoable action). */
export function restoreBackupOps(current: Collections, backup: Collections): Op[] {
  const ops: Op[] = [];
  const cols = new Set([...Object.keys(current), ...Object.keys(backup)]);
  cols.delete('conflicts');
  for (const col of cols) {
    const now = current[col] ?? {};
    const then = backup[col] ?? {};
    for (const [id, doc] of Object.entries(then)) if (JSON.stringify(now[id]) !== JSON.stringify(doc)) ops.push({ op: 'set', col, id, doc });
    for (const id of Object.keys(now)) if (!(id in then)) ops.push({ op: 'del', col, id });
  }
  return ops;
}

/** Trash entries older than `days` (auto-clear). */
export const TRASH_DAYS = 30;
export function expiredTrash(acts: Act[], now = Date.now(), days = TRASH_DAYS): Act[] {
  return acts.filter(a => now - Date.parse(a.t) > days * 86_400_000);
}
/** Drive ids of the PDFs these trash entries moved to trash/ (deleted for good when the trash is emptied). */
export function trashedDriveIds(acts: Act[]): string[] {
  return acts.flatMap(a => a.events.filter(e => e.op === 'file' && e.kind === 'trash' && e.driveId).map(e => (e as { driveId: string }).driveId));
}
