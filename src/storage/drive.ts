// Google Drive REST v3 adapter (fetch only). Scope drive.file: we only ever see files we created.
// Files are found by appProperties (rl_kind, rl_db, rl_schema), never by name, so renaming in Drive is safe.
import { ROOT_FOLDER_NAME } from '../config';
import { SNAPSHOT_SCHEMA, REGISTRY_SCHEMA } from '../core/schemas';
import { chunkName } from './memory';
import { StorageError, type ChunkInfo, type DbRef, type FileRef, type StorageAdapter, type StoredDb, type Version, type FileFolder, type FolderAccess, type Member, type Role, type SharedDb, type SharedDrive } from './types';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const RESUMABLE_CHUNK = 8 * 1024 * 1024; // multiple of 256 KiB

type DFile = { id: string; name: string; version?: string; size?: string; parents?: string[]; appProperties?: Record<string, string>; ownedByMe?: boolean; driveId?: string; owners?: { emailAddress?: string; displayName?: string }[]; capabilities?: { canEdit?: boolean; canShare?: boolean } };

export type TokenSource = {
  /** Current access token (in memory only). */
  token(): Promise<string>;
  /** Called on 401: try to get a fresh token silently; null = user must sign in again. */
  refresh(): Promise<string | null>;
  /** Called on 403 "insufficient scopes": the Drive permission was not granted. */
  scopeMissing?(): void;
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class DriveAdapter implements StorageAdapter {
  readonly kind = 'drive';
  private rootId: string | null = null;
  private appId: string | null = null;
  private cache = new Map<string, string>(); // key -> file id
  maxRetries = 5;
  /** 2.6: with the full Drive permission, also search Shared Drives and shared folders. */
  private allDrives = false;
  setAllDrives(on: boolean) {
    this.allDrives = on;
  }

  constructor(private auth: TokenSource) {}

  // ---------- HTTP with re-auth, backoff, error mapping ----------
  private async req(method: string, url: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}, attempt = 0, reauthed = false): Promise<Response> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new StorageError('No connection to Google Drive', 'offline');
    let token: string;
    try {
      token = await this.auth.token();
    } catch (e) {
      if (e instanceof StorageError) throw e;
      throw new StorageError(e instanceof Error ? e.message : 'Sign in again', typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'auth', 401);
    }
    // Shared Drives (2.6): harmless for My Drive; the resumable session URL carries its own params
    if ((url.startsWith(API) || url.startsWith(UPLOAD)) && !url.includes('supportsAllDrives') && !url.includes('upload_id=')) url += (url.includes('?') ? '&' : '?') + 'supportsAllDrives=true';
    let res: Response;
    try {
      res = await fetch(url, { method, body: init.body ?? null, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
    } catch {
      throw new StorageError('No connection to Google Drive', 'offline');
    }
    if (res.ok || res.status === 308) return res;
    if (res.status === 401 && !reauthed) {
      const t = await this.auth.refresh();
      if (!t) throw new StorageError('Sync paused: click Resume sync, then try again', 'auth', 401);
      return this.req(method, url, init, attempt, true);
    }
    const text = await res.text().catch(() => '');
    if (res.status === 403 && /insufficient.{0,20}scopes|insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(text))
    {
      this.auth.scopeMissing?.();
      throw new StorageError('Google Drive access was not allowed. Use “Sign in again” and tick the Google Drive checkbox.', 'auth', 403);
    }
    const rate = res.status === 429 || (res.status === 403 && /rateLimit|userRateLimit|quotaExceeded/i.test(text));
    if ((rate || res.status >= 500) && attempt < this.maxRetries) {
      await sleep(Math.min(32000, 500 * 2 ** attempt) + Math.random() * 300);
      return this.req(method, url, init, attempt + 1, reauthed);
    }
    if (res.status === 401) throw new StorageError('Sync paused: click Resume sync, then try again', 'auth', 401);
    if (res.status === 404) throw new StorageError('Not found in Google Drive', 'not_found', 404);
    if (rate) throw new StorageError('Google Drive rate limit: try again soon', 'rate', res.status);
    throw new StorageError(`Google Drive error ${res.status}: ${text.slice(0, 200)}`, res.status >= 500 ? 'server' : 'other', res.status);
  }
  private async json<T>(method: string, url: string, body?: unknown): Promise<T> {
    const res = await this.req(method, url, body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    return (await res.json()) as T;
  }

  private async query(props: Record<string, string>, extra = ''): Promise<DFile[]> {
    const q = [
      ...Object.entries(props).map(([k, v]) => `appProperties has { key='${k}' and value='${v.replace(/'/g, "\\'")}' }`),
      'trashed=false',
      ...(extra ? [extra] : []),
    ].join(' and ');
    const out: DFile[] = [];
    let page = '';
    do {
      const all = this.allDrives ? '&includeItemsFromAllDrives=true&corpora=allDrives' : '';
      const url = `${API}/files?spaces=drive&pageSize=1000${all}&fields=nextPageToken,files(id,name,version,size,parents,appProperties,ownedByMe,driveId,owners(emailAddress,displayName),capabilities(canEdit))&q=${encodeURIComponent(q)}${page ? '&pageToken=' + page : ''}`;
      const r = await this.json<{ files: DFile[]; nextPageToken?: string }>('GET', url);
      out.push(...r.files);
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  }
  private async createFolder(name: string, parent: string, props: Record<string, string>): Promise<string> {
    const f = await this.json<DFile>('POST', `${API}/files?fields=id`, { name, mimeType: FOLDER, parents: [parent], appProperties: props });
    return f.id;
  }
  private async findOrCreateFolder(key: string, name: string, parent: string, props: Record<string, string>): Promise<string> {
    const c = this.cache.get(key);
    if (c) return c;
    const found = await this.query(props, `mimeType='${FOLDER}'`);
    const id = found[0]?.id ?? (await this.createFolder(name, parent, props));
    this.cache.set(key, id);
    return id;
  }
  /** multipart create (metadata + JSON body) */
  private async createJson(name: string, parent: string, props: Record<string, string>, doc: unknown): Promise<DFile> {
    const boundary = 'rl' + Math.random().toString(36).slice(2);
    const meta = { name, parents: [parent], mimeType: 'application/json', appProperties: props };
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${typeof doc === 'string' ? doc : JSON.stringify(doc)}\r\n--${boundary}--`;
    const res = await this.req('POST', `${UPLOAD}/files?uploadType=multipart&fields=id,version,size`, { body, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` } });
    return (await res.json()) as DFile;
  }
  private async updateContent(id: string, content: string, type = 'application/json'): Promise<DFile> {
    const res = await this.req('PATCH', `${UPLOAD}/files/${id}?uploadType=media&fields=id,version,size`, { body: content, headers: { 'Content-Type': type } });
    return (await res.json()) as DFile;
  }
  private async readText(id: string): Promise<string> {
    const res = await this.req('GET', `${API}/files/${id}?alt=media`);
    return res.text();
  }
  private async fileVersion(id: string): Promise<string> {
    return (await this.json<DFile>('GET', `${API}/files/${id}?fields=version,trashed`)).version ?? '0';
  }

  // ---------- setup ----------
  async init() {
    if (this.rootId && this.appId) return;
    this.rootId = await this.findOrCreateFolder('root', ROOT_FOLDER_NAME, 'root', { rl_kind: 'root' });
    this.appId = await this.findOrCreateFolder('app', '_app', this.rootId, { rl_kind: 'appdir' });
  }
  private async root(): Promise<string> {
    await this.init();
    return this.rootId!;
  }

  // ---------- registry ----------
  private async registryFile(): Promise<DFile | null> {
    const id = this.cache.get('registry');
    if (id) return { id, name: 'registry.json' };
    const f = (await this.query({ rl_kind: 'registry' }))[0] ?? null;
    if (f) this.cache.set('registry', f.id);
    return f;
  }
  async readRegistry() {
    await this.init();
    const f = await this.registryFile();
    if (!f) return null;
    try {
      const text = await this.readText(f.id);
      return { doc: JSON.parse(text) as unknown, version: await this.fileVersion(f.id) };
    } catch (e) {
      if (e instanceof StorageError && e.code === 'not_found') {
        this.cache.delete('registry');
        return null;
      }
      throw e;
    }
  }
  async writeRegistry(doc: unknown): Promise<Version> {
    await this.init();
    const f = await this.registryFile();
    if (f) {
      try {
        return (await this.updateContent(f.id, JSON.stringify(doc))).version ?? '0';
      } catch (e) {
        if (!(e instanceof StorageError && e.code === 'not_found')) throw e;
        this.cache.delete('registry');
      }
    }
    const c = await this.createJson('registry.json', this.appId!, { rl_kind: 'registry', rl_schema: REGISTRY_SCHEMA }, doc);
    this.cache.set('registry', c.id);
    return c.version ?? '0';
  }

  // ---------- databases ----------
  async listDatabases(): Promise<StoredDb[]> {
    const fs = await this.query({ rl_kind: 'dbfolder' }, `mimeType='${FOLDER}'`);
    // my own folders only (shared ones are offered under "Shared with me")
    return fs.filter(f => f.ownedByMe !== false && !f.driveId).map(f => ({ dbId: f.appProperties?.rl_db ?? '', folderId: f.id, name: f.name })).filter(d => d.dbId);
  }
  async createDatabase(dbId: string, name: string, parent?: string): Promise<DbRef> {
    const folderId = await this.createFolder(name, parent ?? (await this.root()), { rl_kind: 'dbfolder', rl_db: dbId });
    return { dbId, folderId };
  }
  async renameDatabase(db: DbRef, name: string) {
    await this.json('PATCH', `${API}/files/${db.folderId}?fields=id`, { name });
  }
  async trashDatabase(db: DbRef) {
    await this.json('PATCH', `${API}/files/${db.folderId}?fields=id`, { trashed: true });
    for (const k of [...this.cache.keys()]) if (k.includes(db.dbId)) this.cache.delete(k);
  }
  private sub(db: DbRef, kind: 'history' | 'pdfs' | 'media' | 'trash' | 'backups') {
    return this.findOrCreateFolder(`${db.dbId}:${kind}`, kind, db.folderId, { rl_kind: kind, rl_db: db.dbId });
  }

  // ---------- snapshot ----------
  private async snapshotFile(db: DbRef): Promise<DFile | null> {
    const key = `${db.dbId}:snapshot`;
    const id = this.cache.get(key);
    if (id) return { id, name: 'database.json' };
    const f = (await this.query({ rl_kind: 'snapshot', rl_db: db.dbId }))[0] ?? null;
    if (f) this.cache.set(key, f.id);
    return f;
  }
  async snapshotVersion(db: DbRef): Promise<Version | null> {
    const f = await this.snapshotFile(db);
    if (!f) return null;
    try {
      const r = await this.json<{ version: string; trashed?: boolean }>('GET', `${API}/files/${f.id}?fields=version,trashed`);
      if (r.trashed) throw new StorageError('Snapshot was deleted in Drive', 'not_found', 404);
      return r.version;
    } catch (e) {
      if (e instanceof StorageError && e.code === 'not_found') this.cache.delete(`${db.dbId}:snapshot`);
      throw e;
    }
  }
  async readSnapshot(db: DbRef) {
    const f = await this.snapshotFile(db);
    if (!f) return null;
    const text = await this.readText(f.id);
    return { doc: JSON.parse(text) as unknown, version: await this.fileVersion(f.id) };
  }
  async writeSnapshot(db: DbRef, doc: unknown): Promise<Version> {
    const f = await this.snapshotFile(db);
    if (f) {
      try {
        return (await this.updateContent(f.id, JSON.stringify(doc))).version ?? '0';
      } catch (e) {
        if (!(e instanceof StorageError && e.code === 'not_found')) throw e;
        this.cache.delete(`${db.dbId}:snapshot`);
      }
    }
    const c = await this.createJson('database.json', db.folderId, { rl_kind: 'snapshot', rl_db: db.dbId, rl_schema: SNAPSHOT_SCHEMA }, doc);
    this.cache.set(`${db.dbId}:snapshot`, c.id);
    return c.version ?? '0';
  }

  // ---------- side files ----------
  private async sideFile(db: DbRef, name: string): Promise<DFile | null> {
    const key = `${db.dbId}:side:${name}`;
    const id = this.cache.get(key);
    if (id) return { id, name };
    const f = (await this.query({ rl_kind: 'side', rl_db: db.dbId, rl_side: name }))[0] ?? null;
    if (f) this.cache.set(key, f.id);
    return f;
  }
  async readSide(db: DbRef, name: string) {
    const f = await this.sideFile(db, name);
    return f ? (JSON.parse(await this.readText(f.id)) as unknown) : null;
  }
  async writeSide(db: DbRef, name: string, doc: unknown) {
    const f = await this.sideFile(db, name);
    if (f) {
      try {
        await this.updateContent(f.id, JSON.stringify(doc));
        return;
      } catch (e) {
        if (!(e instanceof StorageError && e.code === 'not_found')) throw e;
        this.cache.delete(`${db.dbId}:side:${name}`);
      }
    }
    const c = await this.createJson(name, db.folderId, { rl_kind: 'side', rl_db: db.dbId, rl_side: name }, doc);
    this.cache.set(`${db.dbId}:side:${name}`, c.id);
  }

  // ---------- history chunks ----------
  async listChunks(db: DbRef): Promise<ChunkInfo[]> {
    const fs = await this.query({ rl_kind: 'chunk', rl_db: db.dbId });
    return fs
      .map(f => ({ index: parseInt(f.appProperties?.rl_index ?? '0', 10), fileId: f.id, version: f.version ?? '0', size: parseInt(f.size ?? '0', 10), writer: f.appProperties?.rl_writer ?? '' }))
      .sort((a, b) => a.writer.localeCompare(b.writer) || a.index - b.index);
  }
  private async chunkId(db: DbRef, index: number, writer: string): Promise<string | null> {
    const key = `${db.dbId}:chunk:${writer}:${index}`;
    const c = this.cache.get(key);
    if (c) return c;
    const f = (await this.query({ rl_kind: 'chunk', rl_db: db.dbId, rl_index: String(index), ...(writer ? { rl_writer: writer } : {}) })).find(x => (x.appProperties?.rl_writer ?? '') === writer);
    if (f) this.cache.set(key, f.id);
    return f?.id ?? null;
  }
  async readChunk(db: DbRef, index: number, writer = '') {
    const id = await this.chunkId(db, index, writer);
    if (!id) throw new StorageError('History chunk not found', 'not_found', 404);
    return this.readText(id);
  }
  async writeChunk(db: DbRef, index: number, text: string, writer = ''): Promise<ChunkInfo> {
    const id = await this.chunkId(db, index, writer);
    if (id) {
      const f = await this.updateContent(id, text, 'application/x-ndjson');
      return { index, fileId: id, version: f.version ?? '0', size: text.length, writer };
    }
    const f = await this.createJson(chunkName(index, writer), await this.sub(db, 'history'), { rl_kind: 'chunk', rl_db: db.dbId, rl_index: String(index), ...(writer ? { rl_writer: writer } : {}) }, text);
    this.cache.set(`${db.dbId}:chunk:${writer}:${index}`, f.id);
    return { index, fileId: f.id, version: f.version ?? '0', size: text.length, writer };
  }

  // ---------- backups ----------
  async writeBackup(db: DbRef, day: string, doc: unknown, keep: number) {
    const all = await this.query({ rl_kind: 'backup', rl_db: db.dbId });
    const name = `database-${day}.json`;
    if (!all.some(f => f.name === name)) {
      const f = await this.createJson(name, await this.sub(db, 'backups'), { rl_kind: 'backup', rl_db: db.dbId, rl_schema: SNAPSHOT_SCHEMA }, doc);
      all.push({ ...f, name });
    }
    const sorted = all.sort((a, b) => a.name.localeCompare(b.name));
    for (const old of sorted.slice(0, Math.max(0, sorted.length - keep))) await this.req('DELETE', `${API}/files/${old.id}`);
  }

  async listBackups(db: DbRef) {
    const all = await this.query({ rl_kind: 'backup', rl_db: db.dbId });
    return all.map(f => ({ day: f.name.replace(/^database-|\.json$/g, ''), fileId: f.id })).sort((a, b) => b.day.localeCompare(a.day));
  }
  async readBackup(fileId: string) {
    return JSON.parse(await this.readText(fileId)) as unknown;
  }

  // ---------- files (PDFs): resumable upload ----------
  async uploadFile(db: DbRef, folder: FileFolder, name: string, data: Blob, onProgress?: (sent: number, total: number) => void): Promise<FileRef> {
    const parent = await this.sub(db, folder);
    const total = data.size;
    const mime = folder === 'media' ? data.type || 'application/octet-stream' : 'application/pdf';
    const start = await this.req('POST', `${UPLOAD}/files?uploadType=resumable&fields=id,name,size`, {
      body: JSON.stringify({ name, parents: [parent], mimeType: mime, appProperties: { rl_kind: folder === 'media' ? 'media' : 'pdf', rl_db: db.dbId } }),
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(total) },
    });
    const session = start.headers.get('Location');
    if (!session) throw new StorageError('Upload could not start (no session URL)', 'other');
    let sent = 0;
    for (;;) {
      const end = Math.min(sent + RESUMABLE_CHUNK, total);
      const res = await this.req('PUT', session, { body: data.slice(sent, end), headers: { 'Content-Range': total ? `bytes ${sent}-${end - 1}/${total}` : 'bytes */0' } });
      if (res.status === 308) {
        const range = res.headers.get('Range');
        sent = range ? parseInt(range.split('-')[1] ?? '0', 10) + 1 : end;
        onProgress?.(sent, total);
        continue;
      }
      const f = (await res.json()) as DFile;
      onProgress?.(total, total);
      return { fileId: f.id, name: f.name, size: parseInt(f.size ?? String(total), 10) };
    }
  }
  async downloadFile(fileId: string): Promise<Blob> {
    const res = await this.req('GET', `${API}/files/${fileId}?alt=media`);
    return res.blob();
  }
  async moveFile(db: DbRef, fileId: string, folder: FileFolder, name?: string) {
    const to = await this.sub(db, folder);
    const cur = await this.json<DFile>('GET', `${API}/files/${fileId}?fields=parents`);
    const remove = (cur.parents ?? []).filter(p => p !== to).join(',');
    await this.json('PATCH', `${API}/files/${fileId}?fields=id&addParents=${to}${remove ? '&removeParents=' + remove : ''}`, name ? { name } : {});
  }
  async deleteFile(fileId: string) {
    await this.req('DELETE', `${API}/files/${fileId}`);
  }

  // ---------- sharing (2.6) ----------
  async listMembers(db: DbRef): Promise<Member[]> {
    const r = await this.json<{ permissions: { id: string; type: string; role: string; emailAddress?: string; displayName?: string; deleted?: boolean }[] }>(
      'GET',
      `${API}/files/${db.folderId}/permissions?fields=permissions(id,type,role,emailAddress,displayName,deleted)&pageSize=100`,
    );
    const me = (await this.json<{ user?: { emailAddress?: string } }>('GET', `${API}/about?fields=user(emailAddress)`)).user?.emailAddress?.toLowerCase() ?? '';
    return r.permissions
      .filter(p => !p.deleted && p.emailAddress)
      .map(p => ({ permId: p.id, email: p.emailAddress!, name: p.displayName ?? p.emailAddress!, role: p.role, me: p.emailAddress!.toLowerCase() === me }));
  }
  async addMember(db: DbRef, email: string, role: Role, message?: string) {
    const q = `sendNotificationEmail=true${message ? '&emailMessage=' + encodeURIComponent(message) : ''}`;
    await this.json('POST', `${API}/files/${db.folderId}/permissions?${q}&fields=id`, { type: 'user', role, emailAddress: email });
  }
  async setMemberRole(db: DbRef, permId: string, role: Role) {
    await this.json('PATCH', `${API}/files/${db.folderId}/permissions/${permId}?fields=id`, { role });
  }
  async removeMember(db: DbRef, permId: string) {
    await this.req('DELETE', `${API}/files/${db.folderId}/permissions/${permId}`);
  }
  async folderAccess(db: DbRef): Promise<FolderAccess> {
    const f = await this.json<DFile & { capabilities?: { canEdit?: boolean; canShare?: boolean } }>('GET', `${API}/files/${db.folderId}?fields=ownedByMe,driveId,owners(emailAddress),capabilities(canEdit,canShare)`);
    return { canEdit: f.capabilities?.canEdit !== false, canShare: !!f.capabilities?.canShare, ownedByMe: f.ownedByMe !== false, owner: f.owners?.[0]?.emailAddress ?? '', ...(f.driveId ? { drive: f.driveId } : {}) };
  }
  async listSharedWithMe(): Promise<SharedDb[]> {
    const was = this.allDrives;
    this.allDrives = true;
    try {
      const fs = await this.query({ rl_kind: 'dbfolder' }, `mimeType='${FOLDER}'`);
      return fs
        .filter(f => f.appProperties?.rl_db && (f.ownedByMe === false || !!f.driveId))
        .map(f => ({ dbId: f.appProperties!.rl_db!, folderId: f.id, name: f.name, owner: f.owners?.[0]?.emailAddress ?? '', canEdit: f.capabilities?.canEdit !== false, ...(f.driveId ? { drive: f.driveId } : {}) }));
    } finally {
      this.allDrives = was;
    }
  }
  async listSharedDrives(): Promise<SharedDrive[]> {
    const r = await this.json<{ drives?: { id: string; name: string }[] }>('GET', `${API}/drives?pageSize=100&fields=drives(id,name)`);
    return r.drives ?? [];
  }
}
