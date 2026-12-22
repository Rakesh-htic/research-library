// Library service: the registry of databases and opening sessions. Pure logic over a
// StorageAdapter + LocalStore, so it is unit-testable with MemoryAdapter/MemoryStore.
import { shortId } from '../core/ids';
import { migrateRegistry } from '../core/migrations';
import { DbEntry, Registry, emptyRegistry, type Collections, type Doc } from '../core/schemas';
import { DbSession, statsOf, type DbStats } from '../core/sync';
import { clone, type Op } from '../core/engine';
import type { LocalStore } from '../storage/local';
import { StorageError, type StorageAdapter } from '../storage/types';

export type StartingPoint = { kind: 'empty' } | { kind: 'structure'; from: string } | { kind: 'full'; from: string };

/** Collections copied by "Copy tags + columns/templates" (no papers). */
export const STRUCTURE_COLLECTIONS = ['tagdefs', 'coldefs', 'autotagdefs', 'settings'];
/** Not copied by a full copy until PDFs can be copied too (Phase 7), plus sync-only data. */
export const FULL_COPY_SKIP = ['files', 'conflicts'];

export class Library {
  registry: Registry = emptyRegistry();
  registryReadOnly = false;
  private registryDirty = false;
  private listeners = new Set<() => void>();
  /** Open sessions (in-flight opens included, so two callers never get two sessions). */
  private sessions = new Map<string, Promise<DbSession>>();
  private refs = new Map<string, number>();
  private closeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Delay before an unused session is closed (StrictMode mounts twice). */
  closeDelay = 1500;
  /** The signed-in account: stored on every change as `who` (2.5, for shared databases). */
  who: string | null = null;

  constructor(
    readonly adapter: StorageAdapter,
    readonly store: LocalStore,
  ) {}

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.registry = { ...this.registry };
    for (const l of this.listeners) l();
  }

  // ---------- registry ----------
  /** Show the cached registry at once, then load the one in Drive. */
  async load(): Promise<void> {
    const cached = await this.store.getRegistry();
    if (cached) {
      this.registry = cached;
      this.emit();
    }
    await this.adapter.init();
    const remote = await this.adapter.readRegistry();
    if (remote) {
      const m = migrateRegistry(remote.doc as Record<string, unknown>);
      this.registryReadOnly = m.readOnly;
      const r = Registry.parse(m.doc);
      this.registry = this.registryDirty && cached ? mergeRegistry(r, cached) : r;
      if (m.migrated) await this.saveRegistry();
    } else {
      // first run, or registry.json lost: rebuild from the database folders found in Drive
      const found = await this.adapter.listDatabases();
      const now = new Date().toISOString();
      this.registry = emptyRegistry();
      this.registry.databases = found.map(f => DbEntry.parse({ id: f.dbId, name: f.name, folderId: f.folderId, created: now }));
      await this.saveRegistry();
    }
    await this.store.putRegistry(this.registry);
    this.emit();
  }

  async saveRegistry(): Promise<void> {
    if (this.registryReadOnly) throw new Error('Read-only: the registry was saved by a newer app version. Update the app.');
    await this.store.putRegistry(this.registry);
    this.emit();
    try {
      await this.adapter.writeRegistry(this.registry);
      this.registryDirty = false;
    } catch (e) {
      this.registryDirty = true;
      if (!(e instanceof StorageError && e.code === 'offline')) throw e;
    }
  }

  entry(id: string): DbEntry | undefined {
    return this.registry.databases.find(d => d.id === id);
  }
  private update(id: string, patch: Partial<DbEntry>) {
    this.registry = { ...this.registry, databases: this.registry.databases.map(d => (d.id === id ? { ...d, ...patch } : d)) };
  }

  // ---------- sessions ----------
  open(id: string): Promise<DbSession> {
    const existing = this.sessions.get(id);
    if (existing) return existing;
    const e = this.entry(id);
    if (!e) return Promise.reject(new Error('Database not found'));
    const p = DbSession.open(this.adapter, this.store, { dbId: e.id, folderId: e.folderId, name: e.name, created: e.created }, {
      onStats: st => void this.setStats(id, st),
      onFolderChanged: folderId => {
        this.update(id, { folderId });
        void this.saveRegistry();
      },
    });
    const q = p.then(async s => {
      s.engine.who = this.who;
      // shared database: am I allowed to edit? (checked each time it opens; roles can change)
      if (e.shared)
        await this.adapter
          .folderAccess({ dbId: e.id, folderId: e.folderId })
          .then(a => s.setViewOnly(!a.canEdit))
          .catch(() => undefined);
      return s;
    });
    this.sessions.set(id, q);
    q.catch(() => this.sessions.delete(id));
    return q;
  }
  /** For views: open + keep open while used. Pair every acquire with a release. */
  acquire(id: string): Promise<DbSession> {
    this.refs.set(id, (this.refs.get(id) ?? 0) + 1);
    const t = this.closeTimers.get(id);
    if (t) clearTimeout(t);
    this.closeTimers.delete(id);
    return this.open(id);
  }
  release(id: string) {
    const n = Math.max(0, (this.refs.get(id) ?? 0) - 1);
    this.refs.set(id, n);
    if (n) return;
    this.closeTimers.set(
      id,
      setTimeout(() => {
        this.closeTimers.delete(id);
        if (!this.refs.get(id)) void this.close(id);
      }, this.closeDelay),
    );
  }
  async close(id: string) {
    const p = this.sessions.get(id);
    if (!p) return;
    this.sessions.delete(id);
    const s = await p.catch(() => null);
    await s?.stop();
  }
  async flushAll() {
    await Promise.all([...this.sessions.values()].map(p => p.then(s => s.flush()).catch(() => undefined)));
  }
  async closeAll() {
    await Promise.all([...this.sessions.keys()].map(id => this.close(id)));
  }
  async markOpened(id: string) {
    this.update(id, { lastOpened: new Date().toISOString() });
    await this.saveRegistry().catch(() => undefined);
  }
  /** Home card counts from the open data (no need to wait for the next push). */
  refreshStats(id: string, c: Collections) {
    void this.setStats(id, statsOf(c));
  }
  private async setStats(id: string, st: DbStats) {
    const e = this.entry(id);
    if (!e || (e.stats.papers === st.papers && e.stats.notes === st.notes)) return;
    this.update(id, { stats: { ...e.stats, ...st } });
    await this.saveRegistry().catch(() => undefined);
  }

  /** Full current data of a database (opens it, pulls once). */
  async collectionsOf(id: string): Promise<Collections> {
    const s = await this.open(id);
    await s.pull({ deep: true });
    return clone(s.engine.collections);
  }

  // ---------- create / rename / duplicate / archive / delete ----------
  /** parent: a Shared Drive id (2.6). */
  async create(name: string, start: StartingPoint = { kind: 'empty' }, extra: Partial<DbEntry> = {}, parent?: string): Promise<DbEntry> {
    name = name.trim() || 'Untitled';
    if (this.registry.databases.some(d => !d.archived && d.name.toLowerCase() === name.toLowerCase())) throw new Error(`A database named “${name}” already exists`);
    let initial: Collections = {};
    if (start.kind !== 'empty') {
      const src = await this.collectionsOf(start.from);
      initial = {};
      for (const [col, docs] of Object.entries(src)) {
        if (start.kind === 'structure' ? !STRUCTURE_COLLECTIONS.includes(col) : FULL_COPY_SKIP.includes(col)) continue;
        initial[col] = docs;
      }
    }
    const id = shortId('d');
    const ref = await this.adapter.createDatabase(id, name, parent);
    const now = new Date().toISOString();
    const entry = DbEntry.parse({ id, name, folderId: ref.folderId, created: now, ...extra, ...(parent ? { shared: { owner: '', drive: parent } } : {}), stats: statsOf(initial) });
    this.registry = { ...this.registry, databases: [...this.registry.databases, entry] };
    await this.saveRegistry();
    const s = await this.open(id);
    await s.createRemote();
    const ops: Op[] = [];
    for (const [col, docs] of Object.entries(initial)) for (const [docId, doc] of Object.entries(docs)) ops.push({ op: 'set', col, id: docId, doc: doc as Doc });
    if (ops.length) {
      const src = this.entry((start as { from: string }).from)?.name ?? '';
      s.engine.apply(ops, { by: 'import', label: start.kind === 'full' ? `Copied from ${src}` : `Tags + columns from ${src}` });
      await s.flush();
    }
    return entry;
  }

  async rename(id: string, name: string) {
    name = name.trim();
    if (!name) throw new Error('Name cannot be empty');
    const e = this.entry(id);
    if (!e) throw new Error('Database not found');
    // a database in someone else's Drive: rename only in my list
    if (!e.shared || e.shared.drive) await this.adapter.renameDatabase({ dbId: id, folderId: e.folderId }, name);
    this.update(id, { name });
    void this.sessions.get(id)?.then(s => s.rename(name));
    await this.saveRegistry();
  }

  async duplicate(id: string): Promise<DbEntry> {
    const e = this.entry(id);
    if (!e) throw new Error('Database not found');
    let name = `${e.name} (copy)`;
    for (let n = 2; this.registry.databases.some(d => d.name === name); n++) name = `${e.name} (copy ${n})`;
    return this.create(name, { kind: 'full', from: id }, { color: e.color, icon: e.icon });
  }

  /** App-wide settings (registry.settings), e.g. openalexEmail. */
  async setSetting(key: string, value: unknown) {
    this.registry = { ...this.registry, settings: { ...this.registry.settings, [key]: value } };
    await this.saveRegistry();
  }

  async setArchived(id: string, archived: boolean) {
    this.update(id, { archived });
    await this.saveRegistry();
  }

  async setAppearance(id: string, patch: { color?: number | string; icon?: string }) {
    this.update(id, patch);
    await this.saveRegistry();
  }

  // ---------- sharing (2.6) ----------
  /** Databases shared with me that aren't in my list yet. */
  async sharedWithMe() {
    const all = await this.adapter.listSharedWithMe();
    return all.filter(s => !this.registry.databases.some(d => d.folderId === s.folderId || (d.id === s.dbId && !d.archived)));
  }
  /** Put a shared database in my list (its data stays where it is). */
  async addShared(s: { dbId: string; folderId: string; name: string; owner: string; drive?: string }): Promise<DbEntry> {
    const existing = this.registry.databases.find(d => d.id === s.dbId);
    if (existing) {
      this.update(s.dbId, { folderId: s.folderId, archived: false, shared: { owner: s.owner, ...(s.drive ? { drive: s.drive } : {}) } });
      await this.saveRegistry();
      return this.entry(s.dbId)!;
    }
    const entry = DbEntry.parse({ id: s.dbId, name: s.name, folderId: s.folderId, created: new Date().toISOString(), icon: '👥', shared: { owner: s.owner, ...(s.drive ? { drive: s.drive } : {}) } });
    this.registry = { ...this.registry, databases: [...this.registry.databases, entry] };
    await this.saveRegistry();
    return entry;
  }

  /** Moves the Drive folder to Drive trash (recoverable there for 30 days) and forgets it here.
   *  A database shared with me is only taken off my list (it stays in the owner's Drive). */
  async remove(id: string) {
    const e = this.entry(id);
    if (!e) return;
    await this.close(id);
    if (e.shared && !e.shared.drive) {
      this.registry = { ...this.registry, databases: this.registry.databases.filter(d => d.id !== id) };
      await this.store.deleteDb(id);
      await this.saveRegistry();
      return;
    }
    await this.adapter.trashDatabase({ dbId: id, folderId: e.folderId });
    this.registry = { ...this.registry, databases: this.registry.databases.filter(d => d.id !== id) };
    await this.store.deleteDb(id);
    await this.saveRegistry();
  }
}

/** Registry edited offline here and changed remotely: union by id, local entry wins. */
export function mergeRegistry(remote: Registry, local: Registry): Registry {
  const byId = new Map(remote.databases.map(d => [d.id, d]));
  for (const d of local.databases) byId.set(d.id, { ...byId.get(d.id), ...d });
  return { ...remote, databases: [...byId.values()], settings: { ...remote.settings, ...local.settings } };
}
