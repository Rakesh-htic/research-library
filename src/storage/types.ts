// All persistence goes through StorageAdapter. The UI never calls Drive directly.
// Implementations: DriveAdapter (real), MemoryAdapter (tests / e2e), later LocalFolderAdapter.

/** Where a database lives in the store. */
export type DbRef = { dbId: string; folderId: string };

/** An opaque version tag (Drive file `version`). Changes whenever the file changes. */
export type Version = string;

/** A history chunk. `writer` = the device log it belongs to ('' = the single log of databases before 2.5). */
export type ChunkInfo = { index: number; fileId: string; version: Version; size: number; writer: string };

export type FileRef = { fileId: string; name: string; size: number };

/** Folders of a database for binary files: PDFs, images / videos (2.2), and trash. */
export type FileFolder = 'pdfs' | 'media' | 'trash';

export type StoredDb = { dbId: string; folderId: string; name: string };

// ---------- sharing (2.6) ----------
export type Role = 'writer' | 'reader';
/** A person with access to a database folder. `role` is Drive's: owner / organizer / fileOrganizer / writer / commenter / reader. */
export type Member = { permId: string; email: string; name: string; role: string; me: boolean };
/** A database folder someone shared with me (or in a Shared Drive). */
export type SharedDb = StoredDb & { owner: string; canEdit: boolean; drive?: string };
export type FolderAccess = { canEdit: boolean; canShare: boolean; ownedByMe: boolean; owner: string; drive?: string };
export type SharedDrive = { id: string; name: string };

/** Errors every adapter throws, so the sync engine can react without knowing the backend. */
export class StorageError extends Error {
  constructor(
    message: string,
    readonly code: 'auth' | 'rate' | 'not_found' | 'offline' | 'conflict' | 'server' | 'other',
    readonly status?: number,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

export interface StorageAdapter {
  readonly kind: string;

  /** Find or create the root folder (and _app). Idempotent. */
  init(): Promise<void>;

  // ---------- registry ----------
  readRegistry(): Promise<{ doc: unknown; version: Version } | null>;
  writeRegistry(doc: unknown): Promise<Version>;

  // ---------- databases ----------
  /** Database folders found in the store (to rebuild a lost registry). */
  listDatabases(): Promise<StoredDb[]>;
  /** parent: a Shared Drive id (2.6); default = the app's folder in My Drive. */
  createDatabase(dbId: string, name: string, parent?: string): Promise<DbRef>;
  renameDatabase(db: DbRef, name: string): Promise<void>;
  /** Moves the folder to the store's trash (Drive trash), never hard-deletes. */
  trashDatabase(db: DbRef): Promise<void>;

  // ---------- snapshot ----------
  /** Cheap check: the snapshot's current version (null = no snapshot yet). */
  snapshotVersion(db: DbRef): Promise<Version | null>;
  readSnapshot(db: DbRef): Promise<{ doc: unknown; version: Version } | null>;
  writeSnapshot(db: DbRef, doc: unknown): Promise<Version>;

  // ---------- history (append-only log, chunked) ----------
  /** Chunks of every writer's log (2.5: one log per device, so writers never overwrite each other). */
  listChunks(db: DbRef): Promise<ChunkInfo[]>;
  readChunk(db: DbRef, index: number, writer?: string): Promise<string>;
  /** Create or overwrite chunk `index` of `writer`'s log with the full text. */
  writeChunk(db: DbRef, index: number, text: string, writer?: string): Promise<ChunkInfo>;

  // ---------- backups ----------
  /** Write backups/database-<day>.json if missing; keep the newest `keep`. */
  writeBackup(db: DbRef, day: string, doc: unknown, keep: number): Promise<void>;
  /** Backups newest first: day = 'YYYY-MM-DD'. */
  listBackups(db: DbRef): Promise<{ day: string; fileId: string }[]>;
  readBackup(fileId: string): Promise<unknown>;

  // ---------- side files (small JSON next to database.json, NOT in the history; e.g. recent.json) ----------
  readSide(db: DbRef, name: string): Promise<unknown | null>;
  writeSide(db: DbRef, name: string, doc: unknown): Promise<void>;

  // ---------- files (PDFs) ----------
  uploadFile(db: DbRef, folder: FileFolder, name: string, data: Blob, onProgress?: (sent: number, total: number) => void): Promise<FileRef>;
  downloadFile(fileId: string): Promise<Blob>;
  moveFile(db: DbRef, fileId: string, folder: FileFolder, name?: string): Promise<void>;
  deleteFile(fileId: string): Promise<void>;

  // ---------- sharing (2.6; needs the full Drive permission to see other people's files) ----------
  /** Also look in Shared Drives and folders shared with me. */
  setAllDrives(on: boolean): void;
  listMembers(db: DbRef): Promise<Member[]>;
  /** Share the database folder; Google emails the person (with `message`). */
  addMember(db: DbRef, email: string, role: Role, message?: string): Promise<void>;
  setMemberRole(db: DbRef, permId: string, role: Role): Promise<void>;
  removeMember(db: DbRef, permId: string): Promise<void>;
  folderAccess(db: DbRef): Promise<FolderAccess>;
  /** Database folders other people shared with me, and those in Shared Drives. */
  listSharedWithMe(): Promise<SharedDb[]>;
  listSharedDrives(): Promise<SharedDrive[]>;
}
