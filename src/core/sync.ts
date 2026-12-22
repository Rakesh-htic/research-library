// Sync engine for one open database. Local-first: edits land in memory + IndexedDB (outbox) at once;
// push is debounced 2 s (and runs on tab hide/close); pull runs on open, on focus and every 60 s.
//
// Push order is crash-safe: history chunk first, then the snapshot. On load, events in the logs
// beyond the snapshot's counts are replayed. Remote changes are merged per document
// (merge.ts): last writer wins by event time; a text field changed on both sides keeps the local
// text and stores the remote one in the `conflicts` collection for review.
//
// 2.5 (many writers, e.g. a shared database): every device appends only to its OWN log
// (history/events-<wid>-NNNNNN.jsonl), so two people saving at once never overwrite each other.
// Events are applied newest-wins per document (`stamps` = id of the newest event applied), so every
// device ends with the same data whatever order the logs arrive in. The single log of older
// databases (writer '') is kept and read, never written again.
import { Engine, clone, replay, same, type Op } from './engine';
import { merge3 } from './merge';
import { migrateSnapshot } from './migrations';
import { RLEvent, SNAPSHOT_SCHEMA, SNAPSHOT_VERSION, Snapshot, type Collections, type Doc } from './schemas';
import { shortId, ulidTime } from './ids';
import type { ChunkCount, LocalDb, LocalStore, Logs } from '../storage/local';
import { StorageError, type DbRef, type StorageAdapter, type FileFolder } from '../storage/types';

export const CHUNK_MAX_EVENTS = 2000;
export const CHUNK_MAX_CHARS = 1024 * 1024;
export const KEEP_BACKUPS = 30;

export type SyncState =
  | { kind: 'loading' }
  | { kind: 'saved' }
  | { kind: 'saving'; pending: number }
  | { kind: 'offline'; pending: number }
  | { kind: 'error'; pending: number; message: string }
  | { kind: 'auth'; pending: number }
  | { kind: 'missing'; pending: number }
  | { kind: 'readonly' };

export type DbInfo = { dbId: string; folderId: string; name: string; created: string };
export type DbStats = { papers: number; notes: number };
export type SessionHooks = {
  onStats?: (s: DbStats) => void;
  onFolderChanged?: (folderId: string) => void;
};

const structuredCloneLogs = (l: Logs): Logs => Object.fromEntries(Object.entries(l).map(([w, cs]) => [w, cs.map(c => ({ ...c }))]));
const today = () => new Date().toISOString().slice(0, 10);
const evTime = (e: RLEvent) => Date.parse(e.t) || ulidTime(e.id);

export function statsOf(c: Collections): DbStats {
  const notes = Object.values(c.notes ?? {}).filter(n => typeof n.text === 'string' && n.text.trim()).length;
  return { papers: Object.keys(c.papers ?? {}).length, notes };
}

const docKey = (col: string, id: string) => col + '\u0000' + id;
const byId = (a: RLEvent, b: RLEvent) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const total = (logs: Logs) => Object.values(logs).reduce((n, cs) => n + cs.reduce((m, c) => m + c.count, 0), 0);

/** Apply recorded events newest-wins per document: an event older than the one already applied to
 *  that document is skipped. Mutates and returns `c`; updates `stamps`. */
export function applyLww(c: Collections, stamps: Record<string, string>, events: RLEvent[]): Collections {
  for (const e of events.slice().sort(byId)) {
    if (e.op !== 'set' && e.op !== 'del') continue;
    const k = docKey(e.col, e.docId);
    const s = stamps[k];
    if (s && s > e.id) continue;
    stamps[k] = e.id;
    const col = c[e.col] ?? (c[e.col] = {});
    if (e.after == null) delete col[e.docId];
    else col[e.docId] = clone(e.after);
  }
  return c;
}

function parseLines(text: string): RLEvent[] {
  const out: RLEvent[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = RLEvent.safeParse(JSON.parse(line));
      if (r.success) out.push(r.data);
    } catch {
      /* a torn last line from a crash: ignore */
    }
  }
  return out;
}

export class DbSession {
  engine: Engine;
  state: SyncState = { kind: 'loading' };
  /** Bumped whenever data or state changes (for React). */
  rev = 0;
  pushDelay = 2000;
  pullEvery = 60000;
  private outbox: RLEvent[] = [];
  private local!: LocalDb;
  private lock: Promise<unknown> = Promise.resolve();
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pullTimer: ReturnType<typeof setInterval> | null = null;
  private retries = 0;
  private listeners = new Set<() => void>();
  private persist: Promise<unknown> = Promise.resolve();
  private detach: (() => void)[] = [];

  private constructor(
    private adapter: StorageAdapter,
    private store: LocalStore,
    readonly info: DbInfo,
    private hooks: SessionHooks = {},
  ) {
    this.engine = new Engine();
  }

  /** Open from the local copy (instant), then pull. `ready` resolves after the first pull. */
  static async open(adapter: StorageAdapter, store: LocalStore, info: DbInfo, hooks?: SessionHooks): Promise<DbSession> {
    const s = new DbSession(adapter, store, info, hooks);
    await s.loadLocal();
    return s;
  }

  get ref(): DbRef {
    return { dbId: this.info.dbId, folderId: this.info.folderId };
  }
  /** 2.6: a shared database where I'm a Viewer: read and sync, never write. */
  viewOnly = false;
  setViewOnly(on: boolean) {
    this.viewOnly = on;
    this.engine.readOnly = on || this.local.readOnly;
    this.emit();
  }
  /** Raise the engine's clock floor to an event id we have seen. */
  private seen(id: string | null | undefined) {
    if (id) this.engine.clockFloor = Math.max(this.engine.clockFloor, ulidTime(id));
  }
  /** This device's own log id in this database. */
  get writer(): string {
    return this.local.wid!;
  }
  get pending() {
    return this.outbox.length;
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.rev++;
    for (const l of this.listeners) l();
  }
  private setState(s: SyncState) {
    this.state = s;
    this.emit();
  }

  private async loadLocal() {
    const l = await this.store.getDb(this.info.dbId);
    this.local = l ?? {
      dbId: this.info.dbId,
      folderId: this.info.folderId,
      name: this.info.name,
      created: this.info.created,
      base: {},
      syncedCount: 0,
      lastEventId: null,
      chunks: [],
      lastChunkText: null,
      remoteVersion: null,
      lastBackupDay: null,
      readOnly: false,
    };
    // 2.5: a local copy from before has one log ('') and no stamps; this device gets its own log id
    if (!this.local.logs) this.local = { ...this.local, logs: this.local.chunks.length ? { '': this.local.chunks } : {} };
    if (!this.local.stamps) this.local = { ...this.local, stamps: {} };
    if (!this.local.wid) this.local = { ...this.local, wid: shortId('w') };
    this.outbox = await this.store.getOutbox(this.info.dbId);
    this.engine.replaceCollections(replay(clone(this.local.base), this.outbox));
    this.engine.rememberEvents(this.outbox);
    this.seen(this.local.lastEventId);
    for (const e of this.outbox) this.seen(e.id);
    this.engine.readOnly = this.local.readOnly;
    this.engine.subscribe(evs => this.onLocalEvents(evs));
    this.state = this.local.readOnly ? { kind: 'readonly' } : this.outbox.length ? { kind: 'saving', pending: this.outbox.length } : { kind: 'saved' };
  }

  // ---------- file executor ----------
  // File events are records; this performs them in Drive (an upload is done before its event).
  // trash → move to trash/, move/rename → move to the folder + name in `to`.
  private fileQueue: Promise<unknown> = Promise.resolve();
  private fileErrors: string[] = [];
  private runFileOps(evs: RLEvent[]) {
    for (const e of evs) {
      if (e.op !== 'file' || e.kind === 'upload' || !e.driveId || !e.to) continue;
      const to = e.to;
      const folder: FileFolder = to.startsWith('trash/') ? 'trash' : to.startsWith('media/') ? 'media' : 'pdfs';
      const name = to.split('/').pop();
      this.fileQueue = this.fileQueue.then(() =>
        this.adapter.moveFile(this.ref, e.driveId!, folder, name).catch(err => {
          this.fileErrors.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
        }),
      );
    }
  }
  /** Wait for pending file moves (tests, Empty trash). */
  async filesSettled(): Promise<string[]> {
    await this.fileQueue;
    return this.fileErrors.splice(0);
  }
  uploadPdf(name: string, data: Blob, onProgress?: (sent: number, total: number) => void) {
    return this.adapter.uploadFile(this.ref, 'pdfs', name, data, onProgress);
  }
  /** Images and videos attached to papers (2.2): the database's media/ folder. */
  uploadMedia(name: string, data: Blob, onProgress?: (sent: number, total: number) => void) {
    return this.adapter.uploadFile(this.ref, 'media', name, data, onProgress);
  }
  downloadFile(fileId: string) {
    return this.adapter.downloadFile(fileId);
  }
  /** Small JSON files next to the database that are not part of its history (e.g. recent.json). */
  readSide(name: string) {
    return this.adapter.readSide(this.ref, name);
  }
  writeSide(name: string, doc: unknown) {
    return this.adapter.writeSide(this.ref, name, doc);
  }
  deleteFile(fileId: string) {
    return this.adapter.deleteFile(fileId);
  }

  private onLocalEvents(evs: RLEvent[]) {
    this.runFileOps(evs);
    this.outbox.push(...evs);
    this.persist = this.persist.then(() => this.store.addOutbox(this.info.dbId, evs));
    if (this.state.kind !== 'offline' && this.state.kind !== 'auth' && this.state.kind !== 'missing') this.state = { kind: 'saving', pending: this.outbox.length };
    else this.state = { ...this.state, pending: this.outbox.length };
    this.emit();
    this.schedulePush();
  }

  /** Wait until local writes reached IndexedDB. */
  async persisted() {
    await this.persist;
  }

  // ---------- timers ----------
  private started = false;
  private channel: BroadcastChannel | null = null;
  /** Tell this browser's other tabs that Drive has new data for this database. */
  private announce() {
    try {
      this.channel?.postMessage({ db: this.info.dbId });
    } catch {
      /* channel closed */
    }
  }
  start() {
    if (typeof window === 'undefined' || this.started) return;
    this.started = true;
    this.pullTimer = setInterval(() => void this.pull(), this.pullEvery);
    const onFocus = () => void this.pull();
    const onHide = () => {
      if (document.visibilityState === 'hidden') void this.flush();
    };
    const onOnline = () => void this.flush();
    const onOffline = () => this.outbox.length && this.state.kind !== 'readonly' && this.setState({ kind: 'offline', pending: this.outbox.length });
    window.addEventListener('offline', onOffline);
    this.detach.push(() => window.removeEventListener('offline', onOffline));
    window.addEventListener('focus', onFocus);
    // other tabs of this browser (e.g. the PDF reader in its own tab): pull as soon as one of them saved
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('rl-sync');
      this.channel.onmessage = ev => {
        if ((ev.data as { db?: string } | null)?.db === this.info.dbId) void this.pull();
      };
      this.detach.push(() => {
        this.channel?.close();
        this.channel = null;
      });
    }
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('online', onOnline);
    this.detach.push(
      () => window.removeEventListener('focus', onFocus),
      () => document.removeEventListener('visibilitychange', onHide),
      () => window.removeEventListener('pagehide', onHide),
      () => window.removeEventListener('online', onOnline),
    );
  }
  async stop() {
    if (this.pullTimer) clearInterval(this.pullTimer);
    this.detach.forEach(f => f());
    this.detach = [];
    this.started = false;
    await this.flush().catch(() => undefined);
  }
  schedulePush(delay = this.pushDelay) {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.push();
    }, delay);
  }
  async flush() {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    await this.push();
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.lock.then(fn, fn);
    this.lock = p.catch(() => undefined);
    return p;
  }

  private fail(e: unknown) {
    const pending = this.outbox.length;
    if (e instanceof StorageError) {
      if (e.code === 'offline') return this.setState({ kind: 'offline', pending });
      if (e.code === 'auth') return this.setState({ kind: 'auth', pending });
      if (e.code === 'not_found') return this.setState({ kind: 'missing', pending });
    }
    this.setState({ kind: 'error', pending, message: e instanceof Error ? e.message : String(e) });
    // exponential backoff: 2 s, 4 s, … max 60 s
    this.retries++;
    this.schedulePush(Math.min(60000, 1000 * 2 ** this.retries));
  }

  // ---------- pull ----------
  /** deep: also look for log entries even if the snapshot did not change (crash replay). */
  pull(opts: { deep?: boolean } = {}): Promise<void> {
    return this.run(async () => {
      try {
        await this.pullInner(opts.deep ?? false);
        if (this.state.kind !== 'readonly' && this.state.kind !== 'missing')
          this.setState(this.outbox.length ? { kind: 'saving', pending: this.outbox.length } : { kind: 'saved' });
        if (this.outbox.length) this.schedulePush();
      } catch (e) {
        this.fail(e);
      }
    });
  }

  private async pullInner(deep: boolean) {
    let v: string | null;
    try {
      v = await this.adapter.snapshotVersion(this.ref);
    } catch (e) {
      if (e instanceof StorageError && e.code === 'not_found') v = null;
      else throw e;
    }
    if (v === null) {
      if (this.local.remoteVersion !== null) throw new StorageError('Database file was deleted in Google Drive', 'not_found', 404);
      return; // never pushed yet: nothing remote
    }
    if (v === this.local.remoteVersion && !deep) return;

    const snap = await this.adapter.readSnapshot(this.ref);
    if (!snap) throw new StorageError('Database file was deleted in Google Drive', 'not_found', 404);
    const mig = migrateSnapshot(snap.doc as Record<string, unknown>);
    const S = Snapshot.parse(mig.doc);
    if (mig.readOnly) {
      this.local = { ...this.local, base: S.collections as Collections, readOnly: true, remoteVersion: snap.version };
      this.engine.readOnly = true;
      this.engine.replaceCollections(this.local.base);
      await this.store.putDb(this.local);
      this.setState({ kind: 'readonly' });
      return;
    }
    const SL = (S as { log?: { chunks?: ChunkCount[]; writers?: Logs } }).log;
    const snapLogs: Logs = SL?.writers ? structuredCloneLogs(SL.writers) : SL?.chunks?.length ? { '': SL.chunks.slice() } : {};
    const hasLocal = this.local.remoteVersion !== null && S.eventCount >= this.local.syncedCount;
    const B: Collections = hasLocal ? this.local.base : (S.collections as Collections);
    const stamps: Record<string, string> = hasLocal ? { ...this.local.stamps } : { ...((S as { stamps?: Record<string, string> }).stamps ?? {}) };
    const logs: Logs = hasLocal ? structuredCloneLogs(this.local.logs ?? {}) : snapLogs;

    const { events: remoteNew, logs: newLogs, ownText } = await this.readNew(logs);

    // our own events that already reached the log (crash between chunk and snapshot write)
    const outIds = new Set(this.outbox.map(e => e.id));
    const own = remoteNew.filter(e => outIds.has(e.id)).map(e => e.id);
    if (own.length) {
      const ownSet = new Set(own);
      this.outbox = this.outbox.filter(e => !ownSet.has(e.id));
      await this.store.removeOutbox(this.info.dbId, own);
    }
    const foreign = remoteNew.filter(e => !outIds.has(e.id));

    const oldBase = hasLocal ? this.local.base : B;
    const newBase = applyLww(clone(B), stamps, remoteNew);
    const mergeOps = this.mergeOps(oldBase, newBase, foreign);
    const sorted = remoteNew.slice().sort(byId);

    this.local = {
      ...this.local,
      base: newBase,
      logs: newLogs,
      stamps,
      chunks: newLogs[''] ?? [],
      syncedCount: total(newLogs),
      ownText: ownText !== undefined ? ownText : hasLocal ? (this.local.ownText ?? null) : null,
      lastChunkText: null,
      remoteVersion: snap.version,
      lastEventId: sorted.length ? sorted[sorted.length - 1]!.id : S.lastEventId,
      name: S.name || this.local.name,
    };
    await this.store.putDb(this.local);
    this.engine.rememberEvents(remoteNew);
    this.seen(this.local.lastEventId);
    this.engine.replaceCollections(replay(clone(newBase), this.outbox));
    if (mergeOps.length) this.engine.apply(mergeOps, { label: 'Sync merge' }, { noUndo: true, force: true });
    this.emit();
  }

  /** Docs changed both here (outbox) and remotely: 3-way merge, conflicts saved for review. */
  private mergeOps(oldBase: Collections, newBase: Collections, remote: RLEvent[]): Op[] {
    if (!this.outbox.length || !remote.length) return [];
    const key = (c: string, i: string) => c + '\u0000' + i;
    const rTime = new Map<string, number>();
    for (const e of remote) if (e.op === 'set' || e.op === 'del') rTime.set(key(e.col, e.docId), Math.max(rTime.get(key(e.col, e.docId)) ?? 0, evTime(e)));
    const lTime = new Map<string, number>();
    for (const e of this.outbox) if (e.op === 'set' || e.op === 'del') lTime.set(key(e.col, e.docId), Math.max(lTime.get(key(e.col, e.docId)) ?? 0, evTime(e)));
    const localWorking = replay(clone(oldBase), this.outbox);
    const ops: Op[] = [];
    const now = new Date().toISOString();
    for (const [k, lt] of lTime) {
      const rt = rTime.get(k);
      if (rt === undefined) continue;
      const [col, id] = k.split('\u0000') as [string, string];
      const b = oldBase[col]?.[id] ?? null;
      const l = localWorking[col]?.[id] ?? null;
      const r = newBase[col]?.[id] ?? null;
      const m = merge3(b, l, r, lt, rt);
      // a new event (stamped after everything seen) whenever the result isn't simply the remote value,
      // so newest-wins keeps the merged result on every device
      if (!same(m.value, l) || !same(m.value, r)) ops.push(m.value == null ? { op: 'del', col, id } : { op: 'set', col, id, doc: m.value as Doc });
      for (const c of m.conflicts)
        ops.push({ op: 'set', col: 'conflicts', id: shortId('x'), doc: { col, docId: id, path: c.path, local: c.local, remote: c.remote, t: now } });
    }
    return ops;
  }

  /** Events in every writer's log beyond what `logs` already counts. Only chunks that are new or
   *  whose file changed are downloaded. `ownText` = this device's last chunk text, if it was read. */
  private async readNew(logs: Logs): Promise<{ events: RLEvent[]; logs: Logs; ownText?: string | null }> {
    const list = await this.adapter.listChunks(this.ref);
    const byWriter = new Map<string, typeof list>();
    for (const ch of list) byWriter.set(ch.writer, [...(byWriter.get(ch.writer) ?? []), ch]);
    const out: RLEvent[] = [];
    const next: Logs = {};
    let ownText: string | null | undefined;
    for (const [w, chunks] of byWriter) {
      const known = (logs[w] ?? []).slice().sort((a, b) => a.index - b.index);
      const knownAt = new Map(known.map(c => [c.index, c]));
      const lastKnown = known.length ? known[known.length - 1]!.index : -1;
      const res = new Map<number, ChunkCount>();
      chunks.sort((a, b) => a.index - b.index);
      for (const ch of chunks) {
        const k = knownAt.get(ch.index);
        // unchanged file, or a full older chunk from before versions were kept
        if (k && (k.v === ch.version || (k.v === undefined && ch.index < lastKnown))) {
          res.set(ch.index, { ...k, v: ch.version });
          continue;
        }
        const text = await this.adapter.readChunk(this.ref, ch.index, w);
        const evs = parseLines(text);
        const skip = k?.count ?? 0;
        if (skip > evs.length) throw new Error('History log is shorter than expected: open the database again to resync.');
        out.push(...evs.slice(skip));
        res.set(ch.index, { index: ch.index, count: evs.length, v: ch.version });
        if (w === this.local.wid && ch === chunks[chunks.length - 1]) ownText = text;
      }
      for (const k of known) if (!res.has(k.index)) res.set(k.index, k); // a chunk we know but Drive didn't list: keep its count
      next[w] = [...res.values()].sort((a, b) => a.index - b.index);
    }
    for (const [w, k] of Object.entries(logs)) if (!next[w]) next[w] = k;
    return ownText === undefined ? { events: out, logs: next } : { events: out, logs: next, ownText };
  }

  // ---------- push ----------
  push(): Promise<void> {
    return this.run(async () => {
      if (this.engine.readOnly || this.state.kind === 'missing') return;
      if (!this.outbox.length) {
        if (this.state.kind !== 'saved') this.setState({ kind: 'saved' });
        return;
      }
      try {
        await this.persist;
        this.setState({ kind: 'saving', pending: this.outbox.length });
        if (this.local.remoteVersion !== null) {
          // pick up remote changes first
          let v: string | null = null;
          try {
            v = await this.adapter.snapshotVersion(this.ref);
          } catch (e) {
            if (!(e instanceof StorageError && e.code === 'not_found')) throw e;
          }
          if (v === null) throw new StorageError('Database file was deleted in Google Drive', 'not_found', 404);
          if (v !== this.local.remoteVersion) await this.pullInner(false);
          if (this.engine.readOnly) return;
        }
        await this.pushInner();
        this.retries = 0;
        this.announce();
        this.setState(this.outbox.length ? { kind: 'saving', pending: this.outbox.length } : { kind: 'saved' });
        if (this.outbox.length) this.schedulePush();
      } catch (e) {
        this.fail(e);
      }
    });
  }

  private async pushInner() {
    const events = this.outbox.slice();
    if (!events.length) return;
    const wid = this.writer;
    const logs = structuredCloneLogs(this.local.logs ?? {});
    const counts = (logs[wid] ??= []);
    if (!counts.length) counts.push({ index: 1, count: 0 });
    let cur = counts[counts.length - 1]!;
    let text = this.local.ownText ?? (cur.count > 0 ? await this.adapter.readChunk(this.ref, cur.index, wid) : '');
    let dirty = false;
    for (const e of events) {
      const line = JSON.stringify(e) + '\n';
      if (cur.count > 0 && (cur.count >= CHUNK_MAX_EVENTS || text.length + line.length > CHUNK_MAX_CHARS)) {
        if (dirty) cur.v = (await this.adapter.writeChunk(this.ref, cur.index, text, wid)).version;
        cur = { index: cur.index + 1, count: 0 };
        counts.push(cur);
        text = '';
      }
      text += line;
      cur.count++;
      dirty = true;
    }
    if (dirty) cur.v = (await this.adapter.writeChunk(this.ref, cur.index, text, wid)).version;

    // daily backup = the data as it was BEFORE today's first save (like the desktop app)
    const day = today();
    if (this.local.lastBackupDay !== day) {
      try {
        const prev = this.local.base;
        if (Object.values(prev).some(col => Object.keys(col).length))
          await this.adapter.writeBackup(this.ref, day, { schema: SNAPSHOT_SCHEMA, version: SNAPSHOT_VERSION, dbId: this.info.dbId, name: this.info.name, created: this.info.created, saved: new Date().toISOString(), lastEventId: this.local.lastEventId, eventCount: this.local.syncedCount, collections: prev }, KEEP_BACKUPS);
        this.local = { ...this.local, lastBackupDay: day };
      } catch {
        /* a failed backup must not block saving; retried next push */
      }
    }
    const stamps = { ...this.local.stamps };
    const newBase = applyLww(clone(this.local.base), stamps, events);
    const eventCount = total(logs);
    const sorted = events.slice().sort(byId);
    const snapshot: Snapshot & { log: { chunks: ChunkCount[]; writers: Logs }; stamps: Record<string, string> } = {
      schema: SNAPSHOT_SCHEMA,
      version: SNAPSHOT_VERSION,
      dbId: this.info.dbId,
      name: this.info.name,
      created: this.info.created,
      saved: new Date().toISOString(),
      lastEventId: sorted[sorted.length - 1]!.id,
      eventCount,
      log: { chunks: logs[''] ?? [], writers: logs },
      stamps,
      collections: newBase,
    };
    const version = await this.adapter.writeSnapshot(this.ref, snapshot);
    const ids = events.map(e => e.id);
    const idSet = new Set(ids);
    this.outbox = this.outbox.filter(e => !idSet.has(e.id));
    this.local = { ...this.local, base: newBase, stamps, logs, syncedCount: eventCount, chunks: logs[''] ?? [], ownText: text, lastChunkText: null, remoteVersion: version, lastEventId: snapshot.lastEventId };
    await this.store.putDb(this.local);
    await this.store.removeOutbox(this.info.dbId, ids);
    // newest-wins may have kept another writer's newer value: show what Drive now has (+ edits still waiting)
    const working = replay(clone(newBase), this.outbox);
    if (!same(working, this.engine.collections)) {
      this.engine.replaceCollections(working);
      this.emit();
    }
    this.hooks.onStats?.(statsOf(newBase));
  }

  /** Write a first snapshot for a brand-new (empty) database so it exists in Drive. */
  async createRemote(): Promise<void> {
    return this.run(async () => {
      const snapshot = {
        schema: SNAPSHOT_SCHEMA,
        version: SNAPSHOT_VERSION,
        dbId: this.info.dbId,
        name: this.info.name,
        created: this.info.created,
        saved: new Date().toISOString(),
        lastEventId: null,
        eventCount: 0,
        log: { chunks: [], writers: {} },
        stamps: this.local.stamps ?? {},
        collections: this.local.base,
      };
      const version = await this.adapter.writeSnapshot(this.ref, snapshot);
      this.local = { ...this.local, remoteVersion: version };
      await this.store.putDb(this.local);
    });
  }

  /** The database was deleted in Drive: recreate it from this device's copy (new folder). */
  async recreate(): Promise<void> {
    await this.run(async () => {
      try {
        await this.adapter.trashDatabase(this.ref);
      } catch {
        /* already gone */
      }
      const ref = await this.adapter.createDatabase(this.info.dbId, this.info.name);
      (this.info as { folderId: string }).folderId = ref.folderId;
      this.hooks.onFolderChanged?.(ref.folderId);
      // everything this device has becomes the new truth: base + outbox → snapshot, log restarts
      this.local = { ...this.local, folderId: ref.folderId, chunks: [], logs: {}, ownText: null, lastChunkText: null, syncedCount: 0, remoteVersion: null, lastBackupDay: null };
      await this.store.putDb(this.local);
      const snapshot = {
        schema: SNAPSHOT_SCHEMA,
        version: SNAPSHOT_VERSION,
        dbId: this.info.dbId,
        name: this.info.name,
        created: this.info.created,
        saved: new Date().toISOString(),
        lastEventId: null,
        eventCount: 0,
        log: { chunks: [], writers: {} },
        stamps: this.local.stamps ?? {},
        collections: this.local.base,
      };
      const version = await this.adapter.writeSnapshot(this.ref, snapshot);
      this.local = { ...this.local, remoteVersion: version };
      await this.store.putDb(this.local);
      this.state = { kind: 'saving', pending: this.outbox.length };
    });
    await this.push();
  }

  /** Every event of this database: the whole log in Drive + changes not pushed yet. */
  async loadHistory(): Promise<RLEvent[]> {
    const out: RLEvent[] = [];
    const seen = new Set<string>();
    try {
      for (const ch of await this.adapter.listChunks(this.ref))
        for (const e of parseLines(await this.adapter.readChunk(this.ref, ch.index, ch.writer)))
          if (!seen.has(e.id)) {
            seen.add(e.id);
            out.push(e);
          }
    } catch (e) {
      if (!(e instanceof StorageError && (e.code === 'offline' || e.code === 'not_found'))) throw e;
    }
    for (const e of this.outbox)
      if (!seen.has(e.id)) {
        seen.add(e.id);
        out.push(e);
      }
    out.sort(byId); // logs of several writers → one timeline
    this.engine.rememberEvents(out);
    return out;
  }
  listBackups() {
    return this.adapter.listBackups(this.ref);
  }
  /** Collections of a daily backup (migrated to this app's format). */
  async readBackup(fileId: string): Promise<Collections> {
    const doc = await this.adapter.readBackup(fileId);
    const m = migrateSnapshot(doc as Record<string, unknown>);
    if (m.readOnly) throw new Error('This backup was made by a newer app version. Update the app.');
    return Snapshot.parse(m.doc).collections as Collections;
  }

  rename(name: string) {
    (this.info as { name: string }).name = name;
    this.local = { ...this.local, name };
    void this.store.putDb(this.local);
  }
}
