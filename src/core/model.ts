// Read helpers over the canonical collections (DATA_FORMAT.md). Pure functions, no writes.
import type { Collections, Doc } from './schemas';

export type Paper = {
  id: string;
  title: string;
  date: string;
  year: number | null;
  venue: string;
  kind: string;
  doi: string;
  arxiv: string;
  openalexId: string;
  s2Id: string;
  link: string;
  authors: string[];
  abstract: string;
  autoTags: number[];
  origin: string;
  source: string;
  addedAt: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function toPaper(id: string, d: Doc): Paper {
  const date = str(d.date);
  const y = typeof d.year === 'number' ? d.year : parseInt(date.slice(0, 4), 10);
  return {
    id,
    title: str(d.title) || 'Untitled',
    date,
    year: Number.isFinite(y) ? y : null,
    venue: str(d.venue),
    kind: str(d.kind) || 'Other',
    doi: str(d.doi),
    arxiv: str(d.arxiv),
    openalexId: str(d.openalexId),
    s2Id: str(d.s2Id),
    link: str(d.link),
    authors: Array.isArray(d.authors) ? d.authors.map(str) : [],
    abstract: str(d.abstract),
    autoTags: Array.isArray(d.autoTags) ? d.autoTags.filter((x): x is number => typeof x === 'number') : [],
    origin: str(d.origin) || 'manual',
    source: str(d.source),
    addedAt: str(d.addedAt),
  };
}

/** "DOI / arXiv / ID" cell, like the desktop app's row[5]. */
export function paperRef(p: Paper): string {
  return p.doi || (p.arxiv ? 'arXiv:' + p.arxiv : '') || p.openalexId || p.s2Id || p.id;
}
/** Online link: stored link, else doi.org / arxiv.org / openalex.org. */
export function paperLink(p: Paper): string {
  if (p.link) return p.link;
  if (p.doi) return 'https://doi.org/' + p.doi;
  if (p.arxiv) return 'https://arxiv.org/abs/' + p.arxiv;
  if (/^W\d+$/.test(p.id)) return 'https://openalex.org/' + p.id;
  return '';
}
/** "Added by me": anything not from the original seed list. */
export const isAdded = (p: Paper) => p.origin !== 'seed';

/** Date sort key: 'YYYY' sorts as 'YYYY-00-00' (desktop behaviour). */
export const dateKey = (d: string) => (d.length === 4 ? d + '-00-00' : d);

export type TagDef = { id: string; name: string; color: number | string };
/** Tags in the user's order (tagdefs.order, set by dragging in Tags ▾); tags without an order follow A→Z. */
export function tagDefs(c: Collections): TagDef[] {
  const ord = (d: { order?: unknown }) => (typeof d.order === 'number' ? d.order : Infinity);
  return Object.entries(c.tagdefs ?? {})
    .map(([id, d]) => ({ id, name: str(d.name), color: typeof d.color === 'number' || (typeof d.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.color)) ? (d.color as number | string) : 0, o: ord(d) }))
    .sort((a, b) => (a.o !== b.o ? (a.o < b.o ? -1 : 1) : a.name.localeCompare(b.name)))
    .map(({ o: _o, ...t }) => t);
}
export const paperTags = (c: Collections, pid: string): string[] => {
  const t = c.papertags?.[pid]?.tags;
  return Array.isArray(t) ? (t as string[]) : [];
};
export const noteText = (c: Collections, pid: string): string => str(c.notes?.[pid]?.text);
export const autoTagNames = (c: Collections): Record<number, string> => {
  const out: Record<number, string> = {};
  for (const [k, d] of Object.entries(c.autotagdefs ?? {})) out[Number(k)] = str(d.name);
  return out;
};

// ---------- my columns ----------
export type FieldDef = { id: string; label: string; type: string; options: string[] };
export type ColDef = { id: string; name: string; type: string; options: string[]; fields: FieldDef[]; order: number; hidden: boolean };
export function colDefs(c: Collections): ColDef[] {
  return Object.entries(c.coldefs ?? {})
    .map(([id, d]) => ({
      id,
      name: str(d.name),
      type: str(d.type) || 'text',
      options: Array.isArray(d.options) ? d.options.map(str) : [],
      fields: Array.isArray(d.fields) ? (d.fields as FieldDef[]) : [],
      order: typeof d.order === 'number' ? d.order : 0,
      hidden: !!d.hidden,
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}
export const colVal = (c: Collections, pid: string, colId: string): unknown => (c.colvals?.[pid]?.vals as Record<string, unknown> | undefined)?.[colId];
const empty = (x: unknown) => x === '' || x == null;
export function fieldText(f: { type: string }, x: unknown): string {
  if (empty(x)) return '';
  if (f.type === 'yesno') return x === 'yes' ? 'Yes' : x === 'no' ? 'No' : str(x);
  return str(x);
}
/** Template value as "Label: value; Label: value" (only filled labels). */
export function tplText(def: ColDef, v: unknown): string {
  if (!v || typeof v !== 'object') return empty(v) ? '' : str(v);
  const o = v as Record<string, unknown>;
  return def.fields
    .filter(f => !empty(o[f.id]))
    .map(f => f.label + ': ' + fieldText(f, o[f.id]))
    .join('; ');
}
/** Any column value as display text (desktop valText). */
export function valText(def: ColDef, v: unknown): string {
  if (empty(v)) return '';
  if (def.type === 'template' || typeof v === 'object') return tplText(def, v);
  return fieldText(def, v);
}
export const isEmptyVal = (def: ColDef, v: unknown) => (def.type === 'template' ? !tplText(def, v) : empty(v));
