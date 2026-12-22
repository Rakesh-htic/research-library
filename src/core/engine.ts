// The ONE write path for a database (port of the desktop app's library.js, made pure: no IO here).
// apply(ops, meta) records before/after per document, is all-or-nothing, and groups user writes
// within 600 ms into one action. Undo/redo/revert apply the inverse. The sync engine listens to
// the produced events (outbox) and persists them.
import { eventId } from './ids';
import { validateDoc, type By, type Collections, type Doc, type DocEvent, type FileEvent, type RLEvent } from './schemas';

export const GROUP_MS = 600;

export type SetOp = { op: 'set'; col: string; id: string; doc: Doc };
export type DelOp = { op: 'del'; col: string; id: string };
export type FileOp = { op: 'file'; kind: FileEvent['kind']; from?: string; to?: string; driveId?: string };
export type Op = SetOp | DelOp | FileOp;
export type Meta = { by?: By; label?: string; ref?: string };
export type ApplyResult = { act: string | null; events: RLEvent[] };

/** 'pdfs/a.pdf' → 'trash/a.pdf' */
export const trashPath = (p: string) => 'trash/' + (p.split('/').pop() ?? p);

export const clone = <T>(v: T): T => (v == null ? v : (JSON.parse(JSON.stringify(v)) as T));
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Listener = (events: RLEvent[]) => void;

export class Engine {
  collections: Collections;
  /** act id -> events, for every action this engine knows (session + loaded history). */
  private acts = new Map<string, RLEvent[]>();
  undoStack: string[] = [];
  redoStack: string[] = [];
  private last: { act: string; by: By; label: string; t: number } | null = null;
  private listeners = new Set<Listener>();
  /** Set to true for data written by a newer app version. */
  readOnly = false;
  now: () => number = () => Date.now();
  /** New events are always stamped after every event this device has seen (2.5: a slow clock
   *  never makes your newer edit lose to an older one). */
  clockFloor = 0;
  /** Who makes the changes (shared databases): stored on each event. */
  who: string | null = null;
  private tick() {
    return Math.max(this.now(), this.clockFloor + 1);
  }

  constructor(collections: Collections = {}) {
    this.collections = clone(collections);
  }

  // ---------- reads ----------
  get(col: string, id: string): Doc | null {
    const c = this.collections[col];
    return c && c[id] !== undefined ? c[id]! : null;
  }
  list(col: string): Record<string, Doc> {
    return this.collections[col] ?? {};
  }
  private put(col: string, id: string, doc: Doc | null) {
    const c = this.collections[col] ?? (this.collections[col] = {});
    if (doc == null) delete c[id];
    else c[id] = doc;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Replace the whole state (after a sync merge). Undo stacks are kept. */
  replaceCollections(c: Collections) {
    this.collections = clone(c);
  }

  /** Make actions from loaded history known, so they can be reverted. */
  rememberEvents(events: RLEvent[]) {
    for (const e of events) {
      if (e.op === 'purge') continue;
      const a = this.acts.get(e.act);
      if (a) {
        if (!a.some(x => x.id === e.id)) a.push(e);
      } else this.acts.set(e.act, [e]);
    }
  }
  actEvents(act: string): RLEvent[] {
    return this.acts.get(act) ?? [];
  }

  // ---------- the one write path ----------
  /** opts.noUndo: system writes (sync merge) that must not appear on the undo stack.
   *  opts.force: record an event even when the document doesn't change (sync merge re-stamps a kept value). */
  apply(ops: Op[], meta: Meta = {}, opts: { noUndo?: boolean; force?: boolean } = {}): ApplyResult {
    if (this.readOnly) throw new Error('Read-only: this database was saved by a newer app version. Update the app.');
    const by: By = meta.by ?? 'user';
    const label = meta.label ?? '';
    const now = this.tick();
    const groupable =
      !opts.noUndo && by === 'user' && !label && !!this.last && this.last.by === 'user' && !this.last.label &&
      now - this.last.t < GROUP_MS && this.undoStack[this.undoStack.length - 1] === this.last.act;
    const act = groupable && this.last ? this.last.act : 'a' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const t = new Date(now).toISOString();
    const base = { t, act, by, ...(label ? { label } : {}), ...(meta.ref ? { ref: meta.ref } : {}), ...(this.who ? { who: this.who } : {}) };
    const done: { col: string; id: string; before: Doc | null }[] = [];
    const events: RLEvent[] = [];
    try {
      for (const o of ops) {
        if (o.op === 'file') {
          const e: FileEvent = { id: eventId(now), ...base, op: 'file', kind: o.kind };
          if (o.from !== undefined) e.from = o.from;
          if (o.to !== undefined) e.to = o.to;
          if (o.driveId !== undefined) e.driveId = o.driveId;
          events.push(e);
          continue;
        }
        const before = clone(this.get(o.col, o.id));
        const after = o.op === 'set' ? clone(validateDoc(o.col, o.doc)) : null;
        if (same(before, after) && !opts.force) continue;
        this.put(o.col, o.id, after);
        done.push({ col: o.col, id: o.id, before });
        const e: DocEvent = { id: eventId(now), ...base, op: o.op, col: o.col, docId: o.id, before, after };
        events.push(e);
      }
    } catch (err) {
      // all or nothing: put back what this call already changed
      for (const d of done.reverse()) this.put(d.col, d.id, d.before);
      throw err;
    }
    if (!events.length) return { act: null, events: [] };
    this.rememberEvents(events);
    if (!opts.noUndo) {
      if (!groupable && by !== 'undo') {
        this.undoStack.push(act);
        if (by !== 'redo') this.redoStack = [];
      }
      this.last = { act, by, label, t: now };
    }
    for (const l of this.listeners) l(events);
    return { act, events };
  }

  // ---------- undo / redo / revert ----------
  inverse(events: RLEvent[]): Op[] {
    const ops: Op[] = [];
    for (const e of events.slice().reverse()) {
      if (e.op === 'purge') continue;
      if (e.op === 'file') {
        // undoing an upload moves the file to trash/ (kept until Empty trash)
        if (e.kind === 'upload') ops.push({ op: 'file', kind: 'trash', from: e.to, to: trashPath(e.to ?? ''), ...(e.driveId ? { driveId: e.driveId } : {}) });
        else ops.push({ op: 'file', kind: e.kind === 'trash' ? 'move' : e.kind, from: e.to, to: e.from, ...(e.driveId ? { driveId: e.driveId } : {}) });
        continue;
      }
      ops.push(e.before == null ? { op: 'del', col: e.col, id: e.docId } : { op: 'set', col: e.col, id: e.docId, doc: e.before });
    }
    return ops;
  }
  undo(): ApplyResult | null {
    const a = this.undoStack.pop();
    if (!a) return null;
    const r = this.apply(this.inverse(this.actEvents(a)), { by: 'undo', label: 'Undo', ref: a });
    if (r.act) this.redoStack.push(r.act);
    return r;
  }
  redo(): ApplyResult | null {
    const a = this.redoStack.pop();
    if (!a) return null;
    return this.apply(this.inverse(this.actEvents(a)), { by: 'redo', label: 'Redo', ref: a });
  }
  revert(act: string): ApplyResult {
    return this.apply(this.inverse(this.actEvents(act)), { by: 'revert', label: 'Revert', ref: act });
  }
  /** Empty trash: record which actions were purged (the log keeps every line). Not undoable. */
  purge(acts: string[]): RLEvent[] {
    if (this.readOnly || !acts.length) return [];
    const now = this.tick();
    const e: RLEvent = { id: eventId(now), t: new Date(now).toISOString(), act: 'p' + now.toString(36), by: 'user', op: 'purge', acts };
    for (const l of this.listeners) l([e]);
    return [e];
  }
  canUndo() {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }
}

/** Apply already-recorded doc events to a collections object (used by sync replay). */
export function replay(collections: Collections, events: RLEvent[]): Collections {
  for (const e of events) {
    if (e.op !== 'set' && e.op !== 'del') continue;
    const c = collections[e.col] ?? (collections[e.col] = {});
    if (e.after == null) delete c[e.docId];
    else c[e.docId] = clone(e.after);
  }
  return collections;
}
