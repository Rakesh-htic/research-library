// Local working copy (IndexedDB via Dexie): registry cache, per-database synced base + outbox of
// pending events. The UI reads from memory instantly; this survives reloads, crashes and offline.
import Dexie, { type Table } from 'dexie';
import type { Collections, Registry, RLEvent } from '../core/schemas';

/** Events per chunk as far as we know; `v` = the chunk file's version when we read / wrote it. */
export type ChunkCount = { index: number; count: number; v?: string };
/** Known chunks per writer log ('' = the single log before 2.5). */
export type Logs = Record<string, ChunkCount[]>;

export type LocalDb = {
  dbId: string;
  folderId: string;
  name: string;
  created: string;
  /** State after `syncedCount` remote events (what Drive has). */
  base: Collections;
  syncedCount: number;
  lastEventId: string | null;
  /** Events per history chunk, as far as we know. */
  chunks: ChunkCount[];
  /** Text of the last chunk (so appends don't re-download it). */
  lastChunkText: string | null;
  remoteVersion: string | null;
  lastBackupDay: string | null;
  readOnly: boolean;
  /** 2.5: this device's own log id in this database, all known logs, its own last chunk text, and
   *  per-document stamps (id of the newest event applied) so every device ends with the same data. */
  wid?: string;
  logs?: Logs;
  ownText?: string | null;
  stamps?: Record<string, string>;
};

export interface LocalStore {
  getRegistry(): Promise<Registry | null>;
  putRegistry(r: Registry): Promise<void>;
  getDb(dbId: string): Promise<LocalDb | null>;
  putDb(d: LocalDb): Promise<void>;
  deleteDb(dbId: string): Promise<void>;
  getOutbox(dbId: string): Promise<RLEvent[]>;
  addOutbox(dbId: string, events: RLEvent[]): Promise<void>;
  removeOutbox(dbId: string, ids: string[]): Promise<void>;
  clearAll(): Promise<void>;
}

type OutboxRow = { key?: number; dbId: string; id: string; event: RLEvent };
type KV = { key: string; value: unknown };

class RLDexie extends Dexie {
  kv!: Table<KV, string>;
  dbs!: Table<LocalDb, string>;
  outbox!: Table<OutboxRow, number>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ kv: 'key', dbs: 'dbId', outbox: '++key, dbId, id' });
  }
}

export class DexieStore implements LocalStore {
  private d: RLDexie;
  /** One IndexedDB per signed-in account, so two Google accounts never mix. */
  constructor(account: string) {
    this.d = new RLDexie('research-library:' + account);
  }
  async getRegistry() {
    return ((await this.d.kv.get('registry'))?.value as Registry | undefined) ?? null;
  }
  async putRegistry(r: Registry) {
    await this.d.kv.put({ key: 'registry', value: r });
  }
  async getDb(dbId: string) {
    return (await this.d.dbs.get(dbId)) ?? null;
  }
  async putDb(x: LocalDb) {
    await this.d.dbs.put(x);
  }
  async deleteDb(dbId: string) {
    await this.d.transaction('rw', this.d.dbs, this.d.outbox, async () => {
      await this.d.dbs.delete(dbId);
      await this.d.outbox.where('dbId').equals(dbId).delete();
    });
  }
  async getOutbox(dbId: string) {
    return (await this.d.outbox.where('dbId').equals(dbId).sortBy('key')).map(r => r.event);
  }
  async addOutbox(dbId: string, events: RLEvent[]) {
    await this.d.outbox.bulkAdd(events.map(event => ({ dbId, id: event.id, event })));
  }
  async removeOutbox(dbId: string, ids: string[]) {
    const set = new Set(ids);
    await this.d.outbox.where('dbId').equals(dbId).filter(r => set.has(r.id)).delete();
  }
  async clearAll() {
    await this.d.delete();
  }
}

/** Same contract in memory (unit tests). */
export class MemoryStore implements LocalStore {
  private reg: Registry | null = null;
  private dbs = new Map<string, LocalDb>();
  private out = new Map<string, RLEvent[]>();
  private c = <T>(v: T): T => (v == null ? v : (JSON.parse(JSON.stringify(v)) as T));
  async getRegistry() {
    return this.c(this.reg);
  }
  async putRegistry(r: Registry) {
    this.reg = this.c(r);
  }
  async getDb(id: string) {
    return this.c(this.dbs.get(id) ?? null);
  }
  async putDb(d: LocalDb) {
    this.dbs.set(d.dbId, this.c(d));
  }
  async deleteDb(id: string) {
    this.dbs.delete(id);
    this.out.delete(id);
  }
  async getOutbox(id: string) {
    return this.c(this.out.get(id) ?? []);
  }
  async addOutbox(id: string, events: RLEvent[]) {
    this.out.set(id, [...(this.out.get(id) ?? []), ...this.c(events)]);
  }
  async removeOutbox(id: string, ids: string[]) {
    const s = new Set(ids);
    this.out.set(id, (this.out.get(id) ?? []).filter(e => !s.has(e.id)));
  }
  async clearAll() {
    this.reg = null;
    this.dbs.clear();
    this.out.clear();
  }
}
