// In-memory StorageAdapter for unit tests and the e2e build. Optionally persisted to localStorage
// (so an e2e "reload" keeps the fake Drive), and can simulate being offline.
import { StorageError, type ChunkInfo, type DbRef, type FileRef, type StorageAdapter, type StoredDb, type Version, type FileFolder } from './types';

type FakeFile = { id: string; name: string; parent: string; kind: string; db?: string; index?: number; writer?: string; text?: string; blob?: string; mime?: string; version: number; trashed: boolean };
type State = { files: Record<string, FakeFile>; seq: number };

export class MemoryAdapter implements StorageAdapter {
  readonly kind = 'memory';
  private s: State = { files: {}, seq: 0 };
  offline = false;
  /** Count of calls per method, for tests. */
  calls: Record<string, number> = {};

  /** e2e: like Drive, every call needs a token from this source (expired → 'auth'). */
  constructor(
    private persistKey?: string,
    private tokens?: { token(): Promise<string>; refresh(): Promise<string | null> },
  ) {
    if (persistKey) {
      try {
        const raw = localStorage.getItem(persistKey);
        if (raw) this.s = JSON.parse(raw) as State;
      } catch {
        /* start empty */
      }
    }
  }

  private save() {
    if (!this.persistKey) return;
    try {
      localStorage.setItem(this.persistKey, JSON.stringify(this.s));
    } catch {
      /* quota: ignore in tests */
    }
  }
  private async gate(name: string) {
    this.calls[name] = (this.calls[name] ?? 0) + 1;
    await Promise.resolve();
    // the e2e fake Drive (persisted) follows the browser's online state, like the real one
    if (this.offline || (this.persistKey && typeof navigator !== 'undefined' && navigator.onLine === false)) throw new StorageError('Offline', 'offline');
    if (this.tokens)
      await this.tokens.token().catch(async () => {
        await this.tokens!.refresh();
        throw new StorageError('Sync paused: click Resume sync, then try again', 'auth', 401);
      });
  }
  private add(f: Omit<FakeFile, 'id' | 'version' | 'trashed'>): FakeFile {
    const id = 'mem' + ++this.s.seq;
    const file: FakeFile = { ...f, id, version: 1, trashed: false };
    this.s.files[id] = file;
    this.save();
    return file;
  }
  private find(pred: (f: FakeFile) => boolean): FakeFile | undefined {
    return Object.values(this.s.files).find(f => !f.trashed && !this.inTrashedFolder(f) && pred(f));
  }
  private inTrashedFolder(f: FakeFile): boolean {
    const p = this.s.files[f.parent];
    return !!p && (p.trashed || this.inTrashedFolder(p));
  }
  private touch(f: FakeFile) {
    f.version++;
    this.save();
    return String(f.version);
  }
  private sub(db: DbRef, kind: string): FakeFile {
    const f = this.find(x => x.kind === kind && x.db === db.dbId);
    if (f) return f;
    return this.add({ name: kind, parent: db.folderId, kind, db: db.dbId });
  }

  async init() {
    await this.gate('init');
    if (!this.find(f => f.kind === 'root')) this.add({ name: 'Research Library', parent: 'drive', kind: 'root' });
    if (!this.find(f => f.kind === 'appdir')) this.add({ name: '_app', parent: this.find(f => f.kind === 'root')!.id, kind: 'appdir' });
  }

  async readRegistry() {
    await this.gate('readRegistry');
    const f = this.find(x => x.kind === 'registry');
    return f ? { doc: JSON.parse(f.text ?? 'null') as unknown, version: String(f.version) } : null;
  }
  async writeRegistry(doc: unknown) {
    await this.gate('writeRegistry');
    let f = this.find(x => x.kind === 'registry');
    if (!f) f = this.add({ name: 'registry.json', parent: this.find(x => x.kind === 'appdir')!.id, kind: 'registry', text: JSON.stringify(doc) });
    else f.text = JSON.stringify(doc);
    return this.touch(f);
  }

  async listDatabases(): Promise<StoredDb[]> {
    await this.gate('listDatabases');
    return Object.values(this.s.files)
      .filter(f => f.kind === 'dbfolder' && !f.trashed)
      .map(f => ({ dbId: f.db ?? '', folderId: f.id, name: f.name }));
  }
  async createDatabase(dbId: string, name: string): Promise<DbRef> {
    await this.gate('createDatabase');
    const root = this.find(f => f.kind === 'root');
    if (!root) throw new StorageError('Not initialised', 'other');
    const f = this.add({ name, parent: root.id, kind: 'dbfolder', db: dbId });
    return { dbId, folderId: f.id };
  }
  async renameDatabase(db: DbRef, name: string) {
    await this.gate('renameDatabase');
    const f = this.s.files[db.folderId];
    if (!f || f.trashed) throw new StorageError('Folder not found', 'not_found', 404);
    f.name = name;
    this.touch(f);
  }
  async trashDatabase(db: DbRef) {
    await this.gate('trashDatabase');
    const f = this.s.files[db.folderId];
    if (f) {
      f.trashed = true;
      this.save();
    }
  }

  async snapshotVersion(db: DbRef): Promise<Version | null> {
    await this.gate('snapshotVersion');
    const f = this.find(x => x.kind === 'snapshot' && x.db === db.dbId);
    return f ? String(f.version) : null;
  }
  async readSnapshot(db: DbRef) {
    await this.gate('readSnapshot');
    const f = this.find(x => x.kind === 'snapshot' && x.db === db.dbId);
    return f ? { doc: JSON.parse(f.text ?? 'null') as unknown, version: String(f.version) } : null;
  }
  async writeSnapshot(db: DbRef, doc: unknown) {
    await this.gate('writeSnapshot');
    let f = this.find(x => x.kind === 'snapshot' && x.db === db.dbId);
    if (!f) f = this.add({ name: 'database.json', parent: db.folderId, kind: 'snapshot', db: db.dbId, text: JSON.stringify(doc) });
    else f.text = JSON.stringify(doc);
    return this.touch(f);
  }

  async readSide(db: DbRef, name: string) {
    await this.gate('readSide');
    const f = this.find(x => x.kind === 'side' && x.db === db.dbId && x.name === name);
    return f ? (JSON.parse(f.text ?? 'null') as unknown) : null;
  }
  async writeSide(db: DbRef, name: string, doc: unknown) {
    await this.gate('writeSide');
    const f = this.find(x => x.kind === 'side' && x.db === db.dbId && x.name === name);
    if (!f) this.add({ name, parent: db.folderId, kind: 'side', db: db.dbId, text: JSON.stringify(doc) });
    else {
      f.text = JSON.stringify(doc);
      this.touch(f);
    }
  }

  async listChunks(db: DbRef): Promise<ChunkInfo[]> {
    await this.gate('listChunks');
    return Object.values(this.s.files)
      .filter(f => f.kind === 'chunk' && f.db === db.dbId && !f.trashed && !this.inTrashedFolder(f))
      .map(f => ({ index: f.index ?? 0, fileId: f.id, version: String(f.version), size: (f.text ?? '').length, writer: f.writer ?? '' }))
      .sort((a, b) => a.writer.localeCompare(b.writer) || a.index - b.index);
  }
  async readChunk(db: DbRef, index: number, writer = '') {
    await this.gate('readChunk');
    const f = this.find(x => x.kind === 'chunk' && x.db === db.dbId && x.index === index && (x.writer ?? '') === writer);
    if (!f) throw new StorageError('Chunk not found', 'not_found', 404);
    return f.text ?? '';
  }
  async writeChunk(db: DbRef, index: number, text: string, writer = ''): Promise<ChunkInfo> {
    await this.gate('writeChunk');
    let f = this.find(x => x.kind === 'chunk' && x.db === db.dbId && x.index === index && (x.writer ?? '') === writer);
    if (!f) f = this.add({ name: chunkName(index, writer), parent: this.sub(db, 'history').id, kind: 'chunk', db: db.dbId, index, text, ...(writer ? { writer } : {}) });
    else f.text = text;
    const version = this.touch(f);
    return { index, fileId: f.id, version, size: text.length, writer };
  }

  async writeBackup(db: DbRef, day: string, doc: unknown, keep: number) {
    await this.gate('writeBackup');
    const name = `database-${day}.json`;
    if (!this.find(x => x.kind === 'backup' && x.db === db.dbId && x.name === name))
      this.add({ name, parent: this.sub(db, 'backups').id, kind: 'backup', db: db.dbId, text: JSON.stringify(doc) });
    const all = Object.values(this.s.files)
      .filter(x => x.kind === 'backup' && x.db === db.dbId && !x.trashed)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const old of all.slice(0, Math.max(0, all.length - keep))) delete this.s.files[old.id];
    this.save();
  }
  async listBackups(db: DbRef) {
    await this.gate('listBackups');
    return Object.values(this.s.files)
      .filter(x => x.kind === 'backup' && x.db === db.dbId && !x.trashed)
      .map(x => ({ day: x.name.replace(/^database-|\.json$/g, ''), fileId: x.id }))
      .sort((a, b) => b.day.localeCompare(a.day));
  }
  async readBackup(fileId: string) {
    await this.gate('readBackup');
    const f = this.s.files[fileId];
    if (!f) throw new StorageError('Backup not found', 'not_found', 404);
    return JSON.parse(f.text ?? 'null') as unknown;
  }
  /** Test helper. */
  backupNames(dbId: string): string[] {
    return Object.values(this.s.files)
      .filter(x => x.kind === 'backup' && x.db === dbId)
      .map(x => x.name)
      .sort();
  }

  async uploadFile(db: DbRef, folder: FileFolder, name: string, data: Blob, onProgress?: (sent: number, total: number) => void): Promise<FileRef> {
    await this.gate('uploadFile');
    const buf = new Uint8Array(await data.arrayBuffer());
    let bin = '';
    for (const b of buf) bin += String.fromCharCode(b);
    const f = this.add({ name, parent: this.sub(db, folder).id, kind: folder === 'media' ? 'media' : 'pdf', db: db.dbId, blob: btoa(bin), mime: data.type || 'application/pdf' });
    onProgress?.(buf.length, buf.length);
    return { fileId: f.id, name, size: buf.length };
  }
  async downloadFile(fileId: string): Promise<Blob> {
    await this.gate('downloadFile');
    const f = this.s.files[fileId];
    if (!f || f.blob == null) throw new StorageError('File not found', 'not_found', 404);
    const bin = atob(f.blob);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return new Blob([buf], { type: f.mime ?? 'application/pdf' });
  }
  async moveFile(db: DbRef, fileId: string, folder: FileFolder, name?: string) {
    await this.gate('moveFile');
    const f = this.s.files[fileId];
    if (!f) throw new StorageError('File not found', 'not_found', 404);
    f.parent = this.sub(db, folder).id;
    if (name) f.name = name;
    this.touch(f);
  }
  async deleteFile(fileId: string) {
    await this.gate('deleteFile');
    delete this.s.files[fileId];
    this.save();
  }

  // ---------- test helpers ----------
  /** Delete a snapshot as if the user removed it in Drive. */
  dropSnapshot(dbId: string) {
    const f = this.find(x => x.kind === 'snapshot' && x.db === dbId);
    if (f) delete this.s.files[f.id];
    this.save();
  }
}

export const chunkName = (index: number, writer = '') => `events-${writer ? writer + '-' : ''}${String(index).padStart(6, '0')}.jsonl`;
