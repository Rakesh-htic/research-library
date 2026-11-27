// Writing fields, addressed like the desktop editor:
//   'n'                 my notes
//   '<colId>'           a text column
//   't|<colId>|<fid>'   a text label of a template column ("Template › Label")
import type { Op } from '../../core/engine';
import { colDefs } from '../../core/model';
import type { Collections } from '../../core/schemas';

export type WriteField = { key: string; label: string };

export function writingFields(c: Collections): WriteField[] {
  const out: WriteField[] = [{ key: 'n', label: 'My notes' }];
  for (const d of colDefs(c)) {
    if (d.type === 'text') out.push({ key: d.id, label: d.name });
    if (d.type === 'template') for (const f of d.fields) if (f.type === 'text') out.push({ key: `t|${d.id}|${f.id}`, label: `${d.name} › ${f.label}` });
  }
  return out;
}

export const fieldValid = (c: Collections, key: string) => writingFields(c).some(f => f.key === key);

const vals = (c: Collections, pid: string) => ((c.colvals?.[pid]?.vals ?? {}) as Record<string, unknown>);

export function fieldText(c: Collections, pid: string, key: string): string {
  if (key === 'n') return String(c.notes?.[pid]?.text ?? '');
  if (key.startsWith('t|')) {
    const [, col, fid] = key.split('|') as [string, string, string];
    const v = vals(c, pid)[col];
    return v && typeof v === 'object' ? String((v as Record<string, unknown>)[fid] ?? '') : '';
  }
  const v = vals(c, pid)[key];
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

/** Ops to store `text` in a field; empty text removes the value (and empty docs). */
export function setFieldOps(c: Collections, pid: string, key: string, text: string): Op[] {
  if (fieldText(c, pid, key) === text) return [];
  if (key === 'n') {
    if (!text.trim()) return c.notes?.[pid] ? [{ op: 'del', col: 'notes', id: pid }] : [];
    return [{ op: 'set', col: 'notes', id: pid, doc: { ...(c.notes?.[pid] ?? {}), text, updated: new Date().toISOString() } }];
  }
  const cur = { ...vals(c, pid) };
  if (key.startsWith('t|')) {
    const [, col, fid] = key.split('|') as [string, string, string];
    const tv = { ...((cur[col] && typeof cur[col] === 'object' ? cur[col] : {}) as Record<string, unknown>) };
    if (text.trim()) tv[fid] = text;
    else delete tv[fid];
    if (Object.keys(tv).length) cur[col] = tv;
    else delete cur[col];
  } else if (text.trim()) cur[key] = text;
  else delete cur[key];
  if (!Object.keys(cur).length) return c.colvals?.[pid] ? [{ op: 'del', col: 'colvals', id: pid }] : [];
  return [{ op: 'set', col: 'colvals', id: pid, doc: { ...(c.colvals?.[pid] ?? {}), vals: cur } }];
}
