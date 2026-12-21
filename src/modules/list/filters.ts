// List filters (chips under the search box). "Off" sets, so years/kinds that appear later are on by default.
import { colDefs, colVal, dateKey, isEmptyVal, valText, type ColDef, type Paper } from '../../core/model';
import type { Collections } from '../../core/schemas';
import { evaluate, parseQuery } from './query';
import type { Indexed } from './searchIndex';

export type ColOp = 'filled' | 'empty' | 'contains' | 'eq' | 'gt' | 'lt';
export type ListFilters = {
  my: string[]; // tag ids; '__none' = papers without my tags
  notes: 'all' | 'has' | 'none';
  col: { id: string; op: ColOp; val: string };
  autoOff: number[];
  yearOff: string[];
  kindOff: string[];
  addedOnly: boolean;
  /** State of module filter groups, by group id. */
  ext: Record<string, unknown>;
};
export const emptyFilters = (): ListFilters => ({ my: [], notes: 'all', col: { id: '', op: 'filled', val: '' }, autoOff: [], yearOff: [], kindOff: [], addedOnly: false, ext: {} });

export function activeFilterCount(f: ListFilters): number {
  return f.my.length + (f.notes !== 'all' ? 1 : 0) + (f.col.id ? 1 : 0) + f.autoOff.length + f.yearOff.length + f.kindOff.length + (f.addedOnly ? 1 : 0);
}

export function colMatch(def: ColDef, v: unknown, op: ColOp, val: string): boolean {
  const empty = isEmptyVal(def, v);
  if (op === 'filled') return !empty;
  if (op === 'empty') return empty;
  if (empty) return false;
  const text = valText(def, v).toLowerCase();
  const q = val.trim().toLowerCase();
  if (op === 'contains') return text.includes(q);
  if (op === 'eq') return def.type === 'number' ? Number(v) === Number(val) : text === q;
  if (def.type === 'date') return op === 'gt' ? String(v) > val : String(v) < val;
  return op === 'gt' ? Number(v) > Number(val) : Number(v) < Number(val);
}

export type SortKey = string; // 'date' | 'title' | 'venue' | 'kind' | 'ref' | 'c:<colId>'
export type Sort = { key: SortKey; dir: 1 | -1 };

export function filterPapers(idx: Indexed[], c: Collections, view: 'list' | 'out', q: string, f: ListFilters, extra: ((p: Paper, c: Collections) => boolean)[] = []): Indexed[] {
  const node = parseQuery(q);
  const out = c.excluded ?? {};
  const myTags = new Set(f.my.filter(t => t !== '__none'));
  const wantNone = f.my.includes('__none');
  const autoOff = new Set(f.autoOff);
  const yearOff = new Set(f.yearOff);
  const kindOff = new Set(f.kindOff);
  const def = f.col.id ? colDefs(c).find(d => d.id === f.col.id) : undefined;
  return idx.filter(({ p, r }) => {
    if ((p.id in out) !== (view === 'out')) return false;
    if (yearOff.size && yearOff.has(p.year == null ? 'n.d.' : String(p.year))) return false;
    if (kindOff.has(p.kind)) return false;
    if (autoOff.size && p.autoTags.some(t => autoOff.has(t))) return false;
    if (f.addedOnly && !r.is.has('added')) return false;
    if (f.notes === 'has' && !r.has.has('notes')) return false;
    if (f.notes === 'none' && r.has.has('notes')) return false;
    if (myTags.size || wantNone) {
      const tags = (c.papertags?.[p.id]?.tags as string[] | undefined) ?? [];
      if (!(tags.some(t => myTags.has(t)) || (wantNone && !tags.length))) return false;
    }
    if (def && !colMatch(def, colVal(c, p.id, def.id), f.col.op, f.col.val)) return false;
    for (const x of extra) if (!x(p, c)) return false;
    return evaluate(node, r);
  });
}

export function sortPapers(list: Indexed[], c: Collections, s: Sort, extra: Record<string, (p: Paper, c: Collections) => number | string> = {}): Indexed[] {
  const d = s.dir;
  const arr = list.slice();
  // module columns (key m:<id>): their own sort value; empty last
  const ext = extra[s.key];
  if (ext) {
    const v = new Map(arr.map(i => [i.p.id, ext(i.p, c)]));
    return arr.sort((a, b) => {
      const x = v.get(a.p.id)!;
      const y = v.get(b.p.id)!;
      return x < y ? -d : x > y ? d : 0;
    });
  }
  if (s.key.startsWith('c:')) {
    const def = colDefs(c).find(x => x.id === s.key.slice(2));
    if (def) {
      const num = def.type === 'number';
      const gv = (pid: string) => {
        const v = colVal(c, pid, def.id);
        return isEmptyVal(def, v) ? null : num ? Number(v) : valText(def, v).toLowerCase();
      };
      return arr.sort((a, b) => {
        const x = gv(a.p.id);
        const y = gv(b.p.id);
        if (x == null && y == null) return 0;
        if (x == null) return 1; // empty values always last
        if (y == null) return -1;
        return x < y ? -d : x > y ? d : 0;
      });
    }
  }
  const key = (p: Paper): string =>
    s.key === 'title' ? p.title.toLowerCase() : s.key === 'venue' ? p.venue.toLowerCase() : s.key === 'kind' ? p.kind : s.key === 'ref' ? p.doi || p.id : dateKey(p.date);
  return arr.sort((a, b) => {
    const x = key(a.p);
    const y = key(b.p);
    return x < y ? -d : x > y ? d : a.p.title.localeCompare(b.p.title);
  });
}

/** Year chips from the data, newest first. */
export function yearsOf(idx: Indexed[]): string[] {
  const s = new Set(idx.map(i => (i.p.year == null ? 'n.d.' : String(i.p.year))));
  return [...s].sort((a, b) => b.localeCompare(a));
}
