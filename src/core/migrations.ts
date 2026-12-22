// Versioned formats. MIGRATIONS[n] upgrades a document from version n-1 to n.
// Add one per format change; NEVER edit an old migration (see AI_RULES.md §2).
import { REGISTRY_SCHEMA, REGISTRY_VERSION, SNAPSHOT_SCHEMA, SNAPSHOT_VERSION } from './schemas';

type Json = Record<string, unknown>;
export type Migration = (doc: Json) => Json;

export const SNAPSHOT_MIGRATIONS: Record<number, Migration> = {
  // 2 (2.5): one log per device. The old single log becomes writer '' (read, never written again).
  2: doc => {
    const log = (doc.log ?? {}) as { chunks?: unknown[]; writers?: Record<string, unknown> };
    return { ...doc, log: { ...log, chunks: log.chunks ?? [], writers: log.writers ?? (log.chunks?.length ? { '': log.chunks } : {}) }, stamps: doc.stamps ?? {} };
  },
};
export const REGISTRY_MIGRATIONS: Record<number, Migration> = {};

export type MigrateResult = { doc: Json; migrated: boolean; readOnly: boolean; from: number };

/**
 * Upgrade `doc` to `target`. A doc from a NEWER app version is returned unchanged with readOnly=true:
 * the app may read it but must not write it ("Update the app").
 */
export function migrate(doc: Json, schema: string, target: number, table: Record<number, Migration>): MigrateResult {
  if (doc.schema !== schema) throw new Error(`Not a ${schema} document (schema: ${String(doc.schema)})`);
  const from = typeof doc.version === 'number' ? doc.version : 0;
  if (from > target) return { doc, migrated: false, readOnly: true, from };
  let d = doc;
  for (let v = from + 1; v <= target; v++) {
    const m = table[v];
    if (!m) throw new Error(`Missing migration ${schema} v${v - 1} → v${v}`);
    d = { ...m(d), version: v };
  }
  return { doc: d, migrated: from < target, readOnly: false, from };
}

export const migrateSnapshot = (doc: Json) => migrate(doc, SNAPSHOT_SCHEMA, SNAPSHOT_VERSION, SNAPSHOT_MIGRATIONS);
export const migrateRegistry = (doc: Json) => migrate(doc, REGISTRY_SCHEMA, REGISTRY_VERSION, REGISTRY_MIGRATIONS);
