// Sync engine for one open database. Local-first: edits land in memory + IndexedDB (outbox) at once;
// push is debounced 2 s (and runs on tab hide/close); pull runs on open, on focus and every 60 s.
//
// Push order is crash-safe: history chunk first, then the snapshot. On load, events in the log
// beyond the snapshot's eventCount are replayed. Remote changes are merged per document
// (merge.ts): last writer wins by event time; a text field changed on both sides keeps the local
// text and stores the remote one in the `conflicts` collection for review.
import { Engine, clone, replay, same, type Op } from './engine';
import { merge3 } from './merge';
import { migrateSnapshot } from './migrations';
import { RLEvent, SNAPSHOT_SCHEMA, SNAPSHOT_VERSION, Snapshot, type Collections, type Doc } from './schemas';
import { shortId, ulidTime } from './ids';
import type { ChunkCount, LocalDb, LocalStore } from '../storage/local';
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

const today = () => new Date().toISOString().slice(0, 10);
const evTime = (e: RLEvent) => Date.parse(e.t) || ulidTime(e.id);

export function statsOf(c: Collections): DbStats {
  const notes = Object.values(c.notes ?? {}).filter(n => typeof n.text === 'string' && n.text.trim()).length;
  return { papers: Object.keys(c.papers ?? {}).length, notes };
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
    this.outbox = await this.store.getOutbox(this.info.dbId);
    this.engine.replaceCollections(replay(clone(this.local.base), this.outbox));
    this.engine.rememberEvents(this.outbox);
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
    const snapChunks = ((S as { log?: { chunks?: ChunkCount[] } }).log?.chunks ?? []).slice();
    const hasLocal = this.local.remoteVersion !== null && S.eventCount >= this.local.syncedCount;
    const P = hasLocal ? this.local.syncedCount : S.eventCount;
    const B: Collections = hasLocal ? this.local.base : (S.collections as Collections);
    const counts = hasLocal ? this.local.chunks.slice() : snapChunks;

    const { events: remoteNew, counts: newCounts, lastText } = await this.readFrom(P, counts);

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
    const newBase = replay(clone(B), remoteNew);
    const mergeOps = this.mergeOps(oldBase, newBase, foreign);

    this.local = {
      ...this.local,
      base: newBase,
      syncedCount: P + remoteNew.length,
      chunks: newCounts,
      lastChunkText: lastText,
      remoteVersion: snap.version,
      lastEventId: remoteNew.length ? remoteNew[remoteNew.length - 1]!.id : S.lastEventId,
      name: S.name || this.local.name,
    };
    await this.store.putDb(this.local);
    this.engine.rememberEvents(remoteNew);
    this.engine.replaceCollections(replay(clone(newBase), this.outbox));
    if (mergeOps.length) this.engine.apply(mergeOps, { label: 'Sync merge' }, { noUndo: true });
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
      if (!same(m.value, l)) ops.push(m.value == null ? { op: 'del', col, id } : { op: 'set', col, id, doc: m.value as Doc });
      for (const c of m.conflicts)
        ops.push({ op: 'set', col: 'conflicts', id: shortId('x'), doc: { col, docId: id, path: c.path, local: c.local, remote: c.remote, t: now } });
    }
    return ops;
  }

  /** Read log events from position P onward. `counts` = known events per chunk. */
  private async readFrom(P: number, counts: ChunkCount[]) {
    const list = await this.adapter.listChunks(this.ref);
    if (!list.length) return { events: [] as RLEvent[], counts: [] as ChunkCount[], lastText: null as string | null };
    const known = counts.slice().sort((a, b) => a.index - b.index);
    let acc = 0;
    let start = list[0]!.index;
    let skip = P;
    for (let i = 0; i < known.length; i++) {
      const c = known[i]!;
      const isLast = i === known.length - 1;
      if (!isLast && P >= acc + c.count) {
        acc += c.count;
        continue;
      }
      start = c.index;
      skip = P - acc;
      break;
    }
    const out: RLEvent[] = [];
    const newCounts = new Map(known.map(c => [c.index, c.count]));
    let lastText: string | null = null;
    for (const ch of list) {
      if (ch.index < start) continue;
      const text = await this.adapter.readChunk(this.ref, ch.index);
      const evs = parseLines(text);
      if (ch.index === start) {
        if (skip > evs.length) throw new Error('History log is shorter than expected: open the database again to resync.');
        out.push(...evs.slice(skip));
      } else out.push(...evs);
      newCounts.set(ch.index, evs.length);
      lastText = text;
    }
    return { events: out, counts: [...newCounts].map(([index, count]) => ({ index, count })).sort((a, b) => a.index - b.index), lastText };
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
    const counts = this.local.chunks.map(c => ({ ...c }));
    if (!counts.length) counts.push({ index: 1, count: 0 });
    let cur = counts[counts.length - 1]!;
    let text = this.local.lastChunkText ?? (cur.count > 0 ? await this.adapter.readChunk(this.ref, cur.index) : '');
    let dirty = false;
    for (const e of events) {
      const line = JSON.stringify(e) + '\n';
      if (cur.count > 0 && (cur.count >= CHUNK_MAX_EVENTS || text.length + line.length > CHUNK_MAX_CHARS)) {
        if (dirty) await this.adapter.writeChunk(this.ref, cur.index, text);
        cur = { index: cur.index + 1, count: 0 };
        counts.push(cur);
        text = '';
      }
      text += line;
      cur.count++;
      dirty = true;
    }
    if (dirty) await this.adapter.writeChunk(this.ref, cur.index, text);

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
    const newBase = replay(clone(this.local.base), events);
    const eventCount = this.local.syncedCount + events.length;
    const snapshot: Snapshot & { log: { chunks: ChunkCount[] } } = {
      schema: SNAPSHOT_SCHEMA,
      version: SNAPSHOT_VERSION,
      dbId: this.info.dbId,
      name: this.info.name,
      created: this.info.created,
      saved: new Date().toISOString(),
      lastEventId: events[events.length - 1]!.id,
      eventCount,
      log: { chunks: counts },
      collections: newBase,
    };
    const version = await this.adapter.writeSnapshot(this.ref, snapshot);
    const ids = events.map(e => e.id);
    const idSet = new Set(ids);
    this.outbox = this.outbox.filter(e => !idSet.has(e.id));
    this.local = { ...this.local, base: newBase, syncedCount: eventCount, chunks: counts, lastChunkText: text, remoteVersion: version, lastEventId: snapshot.lastEventId };
    await this.store.putDb(this.local);
    await this.store.removeOutbox(this.info.dbId, ids);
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
        log: { chunks: [] },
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
      this.local = { ...this.local, folderId: ref.folderId, chunks: [], lastChunkText: null, syncedCount: 0, remoteVersion: null, lastBackupDay: null };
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
        log: { chunks: [] },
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
        for (const e of parseLines(await this.adapter.readChunk(this.ref, ch.index)))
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
