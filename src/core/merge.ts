// Three-way merge of one document when both this device and another changed it.
// Rules (per field, nested objects such as colvals.vals are merged per key):
//   only one side changed      → take that side
//   both changed, same value   → take it
//   both changed a TEXT field  → keep local, report the remote text as a conflict (user reviews it)
//   both changed anything else → last writer wins by event time
import { same } from './engine';

export type Conflict = { path: string[]; local: unknown; remote: unknown };
export type MergeResult = { value: unknown; conflicts: Conflict[] };

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

export function merge3(base: unknown, local: unknown, remote: unknown, localTime: number, remoteTime: number, path: string[] = []): MergeResult {
  if (same(local, remote)) return { value: local, conflicts: [] };
  if (same(local, base)) return { value: remote, conflicts: [] };
  if (same(remote, base)) return { value: local, conflicts: [] };
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out: Record<string, unknown> = {};
    const conflicts: Conflict[] = [];
    const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
    for (const k of keys) {
      const r = merge3(b[k], local[k], remote[k], localTime, remoteTime, [...path, k]);
      if (r.value !== undefined) out[k] = r.value;
      conflicts.push(...r.conflicts);
    }
    return { value: out, conflicts };
  }
  if (typeof local === 'string' && typeof remote === 'string') return { value: local, conflicts: [{ path, local, remote }] };
  return { value: remoteTime > localTime ? remote : local, conflicts: [] };
}
