// My columns + templates: build ops only (callers apply them as one undoable action).
// Values (colvals/{pid}.vals[colId]): number → number, yes/no → 'yes'|'no', template → {fieldId: value}.
// Value ops are built against the CURRENT doc: apply one value op per paper per apply() call.
import type { Op } from '../../core/engine';
import { shortId } from '../../core/ids';
import { colDefs, type ColDef, type FieldDef } from '../../core/model';
import type { Collections, Doc } from '../../core/schemas';

export const CTYPES: Record<string, string> = { text: 'Text', number: 'Number', yesno: 'Yes / No', choice: 'Choice list', date: 'Date', link: 'Link', template: 'Template (form)' };
export const FTYPES: Record<string, string> = { text: 'Text', number: 'Number', yesno: 'Yes / No', choice: 'Choice list', date: 'Date', link: 'Link' };

type Sugg = [name: string, type: string, extra?: unknown[]];
/** One-click suggestions (desktop SUGG list, verbatim). */
export const SUGG: Sugg[] = [
  ['Paper card', 'template', [['Hardware', 'text'], ['DOF', 'number'], ['Loop rate (Hz)', 'number'], ['Env. stiffness range', 'text'], ['Guarantee proven', 'yesno'], ['Limitation / open gap', 'text']]],
  ['Robot', 'choice', ['UR5e', 'UR10e', 'Franka FR3 / Panda', 'KUKA LBR iiwa', 'Kinova Gen3', 'Flexiv Rizon', 'ABB', 'Custom']],
  ['DOF', 'number'],
  ['Loop rate (Hz)', 'number'],
  ['Experiment', 'choice', ['Simulation only', 'Real hardware', 'Both']],
  ['Stability / passivity proof', 'yesno'],
  ['Env. stiffness range', 'text'],
  ['Control law', 'text'],
  ['Code available', 'link'],
];

export const parseOpts = (s: string) => [...new Set(String(s || '').split(',').map(x => x.trim()).filter(Boolean))];
const clean = (s: string, max = 60) => s.trim().replace(/\s+/g, ' ').slice(0, max);

export function colByName(c: Collections, name: string): string | null {
  const n = name.trim().toLowerCase();
  for (const [id, d] of Object.entries(c.coldefs ?? {})) if (String(d.name).toLowerCase() === n) return id;
  return null;
}
const def = (c: Collections, id: string) => c.coldefs?.[id] as Doc | undefined;
const setDef = (c: Collections, id: string, patch: Doc): Op => ({ op: 'set', col: 'coldefs', id, doc: { ...(def(c, id) ?? {}), ...patch } });

/** Create a column. For a template, `extra` = labels: "a, b" names or [label, type, options] tuples. */
export function createColOps(c: Collections, name: string, type: string, extra: unknown[] = []): { id: string; ops: Op[] } {
  const n = clean(name);
  if (!n) throw new Error('Type a column name first.');
  if (colByName(c, n)) throw new Error(`“${n}” already exists.`);
  if (!CTYPES[type]) throw new Error('Unknown column type');
  const id = shortId('c');
  const order = Math.max(0, ...colDefs(c).map(d => d.order)) + 1;
  const fields: FieldDef[] =
    type === 'template'
      ? extra.map(o => {
          const t = Array.isArray(o) ? o : [o];
          return { id: shortId('f'), label: clean(String(t[0])), type: FTYPES[String(t[1])] ? String(t[1]) : 'text', options: Array.isArray(t[2]) ? (t[2] as string[]) : [] };
        })
      : [];
  return { id, ops: [{ op: 'set', col: 'coldefs', id, doc: { name: n, type, options: type === 'choice' ? (extra as string[]).map(String) : [], fields, order, hidden: false } }] };
}

export function renameColOps(c: Collections, id: string, name: string): Op[] {
  const n = clean(name);
  const d = def(c, id);
  if (!d || !n || n === d.name) return [];
  const other = colByName(c, n);
  if (other && other !== id) throw new Error(`“${n}” already exists.`);
  return [setDef(c, id, { name: n })];
}
export const retypeColOps = (c: Collections, id: string, type: string): Op[] => (def(c, id) && def(c, id)!.type !== type ? [setDef(c, id, { type })] : []);
export const setOptionsOps = (c: Collections, id: string, opts: string[]): Op[] => (def(c, id) ? [setDef(c, id, { options: opts })] : []);
export const setHiddenOps = (c: Collections, id: string, hidden: boolean): Op[] => (def(c, id) ? [setDef(c, id, { hidden })] : []);

/** Move a column to position `to` (0-based); renumbers order 1..n. */
export function moveColOps(c: Collections, id: string, to: number): Op[] {
  const list = colDefs(c);
  const from = list.findIndex(d => d.id === id);
  if (from < 0) return [];
  const [m] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(to, list.length)), 0, m!);
  return list.flatMap((d, i) => (d.order === i + 1 ? [] : [setDef(c, d.id, { order: i + 1 })]));
}

/** Remove one key from every paper's values (column or template label). */
function stripValues(c: Collections, colId: string, fid?: string): Op[] {
  const ops: Op[] = [];
  for (const [pid, doc] of Object.entries(c.colvals ?? {})) {
    const vals = { ...((doc.vals ?? {}) as Record<string, unknown>) };
    if (!(colId in vals)) continue;
    if (fid) {
      const tv = vals[colId];
      if (!tv || typeof tv !== 'object' || !(fid in (tv as object))) continue;
      const rest = { ...(tv as Record<string, unknown>) };
      delete rest[fid];
      if (Object.keys(rest).length) vals[colId] = rest;
      else delete vals[colId];
    } else delete vals[colId];
    ops.push(Object.keys(vals).length ? { op: 'set', col: 'colvals', id: pid, doc: { ...doc, vals } } : { op: 'del', col: 'colvals', id: pid });
  }
  return ops;
}
export function colCount(c: Collections, colId: string): number {
  let n = 0;
  for (const d of Object.values(c.colvals ?? {})) {
    const v = (d.vals as Record<string, unknown> | undefined)?.[colId];
    if (v !== '' && v != null && !(typeof v === 'object' && !Object.keys(v as object).length)) n++;
  }
  return n;
}
export const deleteColOps = (c: Collections, id: string): Op[] => (def(c, id) ? [...stripValues(c, id), { op: 'del', col: 'coldefs', id }] : []);

// ---------- template labels ----------
const fieldsOf = (c: Collections, colId: string): FieldDef[] => ((def(c, colId)?.fields as FieldDef[] | undefined) ?? []).map(f => ({ ...f }));
const labelTaken = (fs: FieldDef[], label: string, except?: string) => fs.some(f => f.id !== except && f.label.toLowerCase() === label.toLowerCase());

/** A label added anywhere applies to every paper. */
export function addLabelOps(c: Collections, colId: string, label: string, type = 'text', opts: string[] = []): { id: string; ops: Op[] } {
  const l = clean(label);
  if (!l) throw new Error('Type a label first.');
  const fs = fieldsOf(c, colId);
  if (labelTaken(fs, l)) throw new Error(`“${l}” already exists.`);
  const id = shortId('f');
  return { id, ops: [setDef(c, colId, { fields: [...fs, { id, label: l, type: FTYPES[type] ? type : 'text', options: type === 'choice' ? opts : [] }] })] };
}
export function updateLabelOps(c: Collections, colId: string, fid: string, patch: Partial<FieldDef>): Op[] {
  const fs = fieldsOf(c, colId);
  const f = fs.find(x => x.id === fid);
  if (!f) return [];
  if (patch.label !== undefined) {
    const l = clean(patch.label);
    if (!l || l === f.label) delete patch.label;
    else if (labelTaken(fs, l, fid)) throw new Error(`“${l}” already exists.`);
    else patch.label = l;
  }
  const next = { ...f, ...patch };
  if (JSON.stringify(next) === JSON.stringify(f)) return [];
  return [setDef(c, colId, { fields: fs.map(x => (x.id === fid ? next : x)) })];
}
export function moveLabelOps(c: Collections, colId: string, fid: string, dir: -1 | 1): Op[] {
  const fs = fieldsOf(c, colId);
  const i = fs.findIndex(f => f.id === fid);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= fs.length) return [];
  [fs[i], fs[j]] = [fs[j]!, fs[i]!];
  return [setDef(c, colId, { fields: fs })];
}
export const deleteLabelOps = (c: Collections, colId: string, fid: string): Op[] => [
  ...stripValues(c, colId, fid),
  setDef(c, colId, { fields: fieldsOf(c, colId).filter(f => f.id !== fid) }),
];

// ---------- values ----------
/** Normalise a typed value: number → number, empty → '' (= remove). */
export function normValue(type: string, raw: unknown): unknown {
  if (raw == null) return '';
  if (type === 'number') {
    const s = String(raw).trim();
    return s === '' || Number.isNaN(Number(s)) ? '' : Number(s);
  }
  if (typeof raw === 'string' && (type === 'text' || type === 'link')) return raw.replace(/\s+$/, '') === '' ? '' : raw;
  return raw;
}
const valsOf = (c: Collections, pid: string) => ({ ...((c.colvals?.[pid]?.vals ?? {}) as Record<string, unknown>) });
function writeVals(c: Collections, pid: string, vals: Record<string, unknown>): Op[] {
  if (!Object.keys(vals).length) return c.colvals?.[pid] ? [{ op: 'del', col: 'colvals', id: pid }] : [];
  return [{ op: 'set', col: 'colvals', id: pid, doc: { ...(c.colvals?.[pid] ?? {}), vals } }];
}
export function setValOps(c: Collections, pid: string, colId: string, raw: unknown): Op[] {
  const d = colDefs(c).find(x => x.id === colId);
  if (!d) return [];
  const v = normValue(d.type, raw);
  const vals = valsOf(c, pid);
  if (v === '' || v == null) {
    if (!(colId in vals)) return [];
    delete vals[colId];
  } else {
    if (vals[colId] === v) return [];
    vals[colId] = v;
  }
  return writeVals(c, pid, vals);
}
export function setTplValOps(c: Collections, pid: string, colId: string, fid: string, raw: unknown): Op[] {
  const d = colDefs(c).find(x => x.id === colId);
  const f = d?.fields.find(x => x.id === fid);
  if (!d || !f) return [];
  const v = normValue(f.type, raw);
  const vals = valsOf(c, pid);
  const tv = { ...((vals[colId] && typeof vals[colId] === 'object' ? vals[colId] : {}) as Record<string, unknown>) };
  if (v === '' || v == null) {
    if (!(fid in tv)) return [];
    delete tv[fid];
  } else {
    if (tv[fid] === v) return [];
    tv[fid] = v;
  }
  if (Object.keys(tv).length) vals[colId] = tv;
  else delete vals[colId];
  return writeVals(c, pid, vals);
}

/** "+ New choice": add it to the column (or template label) options and set it, in one action. */
export function newChoiceOps(c: Collections, pid: string, colId: string, value: string, fid?: string): Op[] {
  const v = clean(value, 80);
  if (!v) return [];
  const d = colDefs(c).find(x => x.id === colId) as ColDef | undefined;
  if (!d) return [];
  const ops: Op[] = [];
  if (fid) {
    const f = d.fields.find(x => x.id === fid);
    if (f && !f.options.includes(v)) ops.push(...updateLabelOps(c, colId, fid, { options: [...f.options, v] }));
  } else if (!d.options.includes(v)) ops.push(setDef(c, colId, { options: [...d.options, v] }));
  // values are computed against the (unchanged) value doc, so both ops apply together
  ops.push(...(fid ? setTplValOps(c, pid, colId, fid, v) : setValOps(c, pid, colId, v)));
  return ops;
}
