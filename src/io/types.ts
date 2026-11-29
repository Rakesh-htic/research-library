// Import / export contracts. See docs/IMPORT_EXPORT.md.
import type { Collections } from '../core/schemas';

export const INTERCHANGE_SCHEMA = 'rl-interchange';
export const INTERCHANGE_VERSION = 1;

/** One PDF that travels with a bundle. `ref` = path inside the source (folder / zip). */
export type BundleFile = { pid: string; name: string; sha256: string; size: number; ref: string };

/** Event of an imported (foreign) log, shown read-only as "Imported history". */
export type ImportedEvent = { t: string; act: string; by: string; label?: string; op: string; col?: string; docId?: string; before?: unknown; after?: unknown; kind?: string; from?: string; to?: string };

export type InterchangeBundle = {
  schema: typeof INTERCHANGE_SCHEMA;
  version: number;
  exportedAt: string;
  app: string;
  database: { name: string; settings: Record<string, unknown> };
  collections: Collections;
  files: BundleFile[];
  history?: ImportedEvent[];
};

/** A file picked by the user (single files, a folder, or entries of a zip). */
export type ImportFile = { path: string; name: string; size: number; blob: Blob };
export const fileFrom = (f: File): ImportFile => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, name: f.name, size: f.size, blob: f });
export const textOf = (f: ImportFile) => f.blob.text();
export const ext = (f: ImportFile) => (f.name.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase();

export type ParseCtx = {
  warn(msg: string): void;
  progress?(msg: string): void;
  /** CSV/TSV: column mapping chosen in the wizard. */
  mapping?: Record<string, string>;
};
export type Parsed = { bundle: InterchangeBundle; blobs: Map<string, Blob>; warnings: string[] };

export type Importer = {
  id: string;
  label: string;
  version: number;
  accepts: { extensions: string[]; mime?: string[] };
  /** 0..1: how sure this importer is that it can read these files. */
  detect(files: ImportFile[]): Promise<number>;
  parse(files: ImportFile[], ctx: ParseCtx): Promise<{ bundle: InterchangeBundle; blobs?: Map<string, Blob> }>;
};

export type ExportScope = 'database' | 'filter';
export type ExportCtx = { name: string; pids: string[]; withPdfs?: boolean; withHistory?: boolean; download?(fileId: string): Promise<Blob>; history?: () => Promise<ImportedEvent[]> };
export type Exporter = {
  id: string;
  label: string;
  version: number;
  scopes: ExportScope[];
  run(c: Collections, ctx: ExportCtx): Promise<{ filename: string; blob: Blob }>;
  /** Optional: the same export as loose files, for "Save to folder" (paths may contain '/'). */
  folder?(c: Collections, ctx: ExportCtx): Promise<{ name: string; files: Record<string, Uint8Array> }>;
};

export function emptyBundle(name: string): InterchangeBundle {
  return { schema: INTERCHANGE_SCHEMA, version: INTERCHANGE_VERSION, exportedAt: new Date().toISOString(), app: 'research-library-web', database: { name, settings: {} }, collections: {}, files: [] };
}
