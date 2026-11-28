// Sync conflicts: conflicts/{id} = {col, docId, path[], local, remote, t}. A text field changed on two devices:
// this device's text was kept, the other device's text is stored here until the user decides.
import type { Op } from '../../core/engine';
import type { Collections, Doc } from '../../core/schemas';

export type Conflict = { id: string; col: string; docId: string; path: string[]; local: unknown; remote: unknown; t: string };
export const SEP = '\n\n---\n\n';

export function conflictsOf(c: Collections): Conflict[] {
  return Object.entries(c.conflicts ?? {})
    .map(([id, d]) => ({ id, col: String(d.col), docId: String(d.docId), path: (d.path as string[]) ?? [], local: d.local, remote: d.remote, t: String(d.t ?? '') }))
    .sort((a, b) => b.t.localeCompare(a.t));
}

export function getAt(doc: unknown, path: string[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), doc);
}
export function setAt(doc: Doc, path: string[], v: unknown): Doc {
  const out = JSON.parse(JSON.stringify(doc ?? {})) as Doc;
  let o: Record<string, unknown> = out;
  path.forEach((k, i) => {
    if (i === path.length - 1) o[k] = v;
    else o = (o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {})) as Record<string, unknown>;
  });
  return out;
}

/** Human label of the field: "My notes", "Control law", "Paper card › Hardware". */
export function fieldLabel(c: Collections, x: Conflict): string {
  if (x.col === 'notes') return 'My notes';
  if (x.col === 'colvals' && x.path[0] === 'vals') {
    const def = c.coldefs?.[x.path[1] ?? ''];
    const name = String(def?.name ?? 'Column');
    if (x.path[2]) {
      const f = ((def?.fields as { id: string; label: string }[]) ?? []).find(y => y.id === x.path[2]);
      return `${name} › ${f?.label ?? x.path[2]}`;
    }
    return name;
  }
  return `${x.col} · ${x.path.join('.')}`;
}

export type Choice = 'keep' | 'other' | 'both';
/** Resolve one conflict as one undoable action. */
export function resolveOps(c: Collections, x: Conflict, choice: Choice): Op[] {
  const ops: Op[] = [];
  if (choice !== 'keep') {
    const cur = c[x.col]?.[x.docId] ?? {};
    const now = getAt(cur, x.path);
    const next = choice === 'other' ? x.remote : typeof now === 'string' && typeof x.remote === 'string' ? now + SEP + x.remote : x.remote;
    let doc = setAt(cur, x.path, next);
    if (x.col === 'notes') doc = { ...doc, updated: new Date().toISOString() };
    ops.push({ op: 'set', col: x.col, id: x.docId, doc });
  }
  ops.push({ op: 'del', col: 'conflicts', id: x.id });
  return ops;
}
