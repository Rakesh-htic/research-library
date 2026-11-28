// CSV / TSV with a column-mapping step: each header → a paper field, my tags / notes, a new column
// (text), a template label ("Template › Label"), or ignore. Our own CSV export maps back exactly.
import type { Collections, Doc } from '../../core/schemas';
import { shortId } from '../../core/ids';
import { parseDelimited } from '../../io/formats/csv';
import { metaToPaper } from '../../io/formats/paper';
import { emptyBundle, ext, textOf, type ImportFile, type Importer } from '../../io/types';
import { AUTO_TAG_NAMES } from '../research-library-1/autotags';

export const TARGETS: { v: string; l: string }[] = [
  { v: 'ignore', l: 'Ignore' },
  { v: 'pid', l: 'Paper ID' },
  { v: 'title', l: 'Title' },
  { v: 'date', l: 'Date' },
  { v: 'year', l: 'Year' },
  { v: 'venue', l: 'Venue' },
  { v: 'kind', l: 'Kind' },
  { v: 'doi', l: 'DOI' },
  { v: 'arxiv', l: 'arXiv id' },
  { v: 'id', l: 'DOI / arXiv / ID' },
  { v: 'link', l: 'Link' },
  { v: 'authors', l: 'Authors (; separated)' },
  { v: 'abstract', l: 'Abstract' },
  { v: 'tags', l: 'My tags (; separated)' },
  { v: 'autotags', l: 'Auto tags (; separated)' },
  { v: 'notes', l: 'My notes' },
  { v: 'excluded', l: 'Not required (yes)' },
];
const GUESS: Record<string, string> = {
  'paper id': 'pid', pid: 'pid', title: 'title', date: 'date', year: 'year', venue: 'venue', journal: 'venue', source: 'venue', kind: 'kind', type: 'kind',
  doi: 'doi', arxiv: 'arxiv', id: 'id', 'doi / arxiv / id': 'id', link: 'link', url: 'link', authors: 'authors', author: 'authors', abstract: 'abstract',
  'my tags': 'tags', tags: 'tags', keywords: 'tags', 'auto tags': 'autotags', 'my notes': 'notes', notes: 'notes', 'not required': 'excluded',
};
export function guessMapping(headers: string[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const h of headers) {
    const k = h.trim().toLowerCase();
    m[h] = GUESS[k] ?? (h.includes(' › ') ? 'tpl:' + h : h.trim() ? 'col:' + h.trim() : 'ignore');
  }
  return m;
}
export async function readTable(files: ImportFile[]): Promise<string[][]> {
  const f = files.find(x => ['.csv', '.tsv', '.txt'].includes(ext(x)))!;
  return parseDelimited(await textOf(f), ext(f) === '.tsv' ? '\t' : undefined);
}
const list = (s: string) => s.split(/;\s*/).map(x => x.trim()).filter(Boolean);

export const importer: Importer = {
  id: 'csv-1',
  label: 'CSV / TSV (map the columns)',
  version: 1,
  accepts: { extensions: ['.csv', '.tsv', '.txt'], mime: ['text/csv', 'text/tab-separated-values'] },
  async detect(files) {
    const f = files.find(x => ['.csv', '.tsv'].includes(ext(x)));
    if (!f) return 0;
    const head = (await f.blob.slice(0, 2000).text()).split('\n', 1)[0]!.toLowerCase();
    return /\btitle\b/.test(head) ? 0.9 : 0.5;
  },
  async parse(files, ctx) {
    const rows = await readTable(files);
    const head = rows[0] ?? [];
    const map = ctx.mapping ?? guessMapping(head);
    if (!Object.values(map).includes('title')) throw new Error('Map one column to Title.');
    const b = emptyBundle('Imported CSV');
    const c: Collections = { papers: {}, autotagdefs: {}, excluded: {}, papertags: {}, tagdefs: {}, notes: {}, coldefs: {}, colvals: {} };
    const tagIds = new Map<string, string>();
    const autoIdx = new Map(AUTO_TAG_NAMES.map((n, i) => [n.toLowerCase(), i]));
    const colIds = new Map<string, string>();
    const fieldIds = new Map<string, string>();
    const colFor = (name: string, type: string) => {
      let id = colIds.get(name);
      if (!id) {
        id = shortId('c');
        colIds.set(name, id);
        c.coldefs![id] = { name, type, options: [], fields: [], order: colIds.size, hidden: false };
      }
      return id;
    };
    rows.slice(1).forEach((r, n) => {
      const get = (t: string) => head.map((h, i) => (map[h] === t ? (r[i] ?? '').trim() : '')).find(Boolean) ?? '';
      const id = get('id');
      const meta = {
        pid: get('pid') || (/^(W\d+|S2:\S+|M:\S+|DOI:\S+)$/.test(id) ? id : ''),
        title: get('title'),
        date: get('date') || get('year'),
        venue: get('venue'),
        kind: get('kind'),
        doi: get('doi') || (/^10\.\d{4,9}\//.test(id) ? id : ''),
        arxiv: get('arxiv') || (/^\d{4}\.\d{4,5}/.test(id) ? id : ''),
        authors: list(get('authors')),
        abstract: get('abstract'),
        source: 'CSV',
        ...(get('link') ? { link: get('link') } : {}),
      };
      const p = metaToPaper(meta, n);
      if (!p) return ctx.warn(`Row ${n + 2}: no title, skipped.`);
      const auto = list(get('autotags'))
        .map(x => autoIdx.get(x.toLowerCase()))
        .filter((x): x is number => x !== undefined);
      c.papers![p.pid] = { ...p.doc, autoTags: auto };
      const tags = list(get('tags')).map(t => {
        let tid = tagIds.get(t.toLowerCase());
        if (!tid) {
          tid = shortId('t');
          tagIds.set(t.toLowerCase(), tid);
          c.tagdefs![tid] = { name: t, color: (tagIds.size - 1) % 8 };
        }
        return tid;
      });
      if (tags.length) c.papertags![p.pid] = { tags };
      const note = get('notes');
      if (note) c.notes![p.pid] = { text: note, updated: '' };
      if (/^(yes|y|true|1|x)$/i.test(get('excluded'))) c.excluded![p.pid] = { title: p.doc.title as string, date: p.doc.date as string, ref: (p.doc.doi as string) || p.pid };
      const vals: Record<string, unknown> = {};
      head.forEach((h, i) => {
        const t = map[h] ?? '';
        const v = (r[i] ?? '').trim();
        if (!v) return;
        if (t.startsWith('col:')) vals[colFor(t.slice(4), 'text')] = v;
        if (t.startsWith('tpl:')) {
          const [tpl, label] = t.slice(4).split(' › ') as [string, string];
          const cid = colFor(tpl, 'template');
          const def = c.coldefs![cid]! as Doc & { fields: { id: string; label: string; type: string; options: string[] }[] };
          let fid = fieldIds.get(tpl + '\u0000' + label);
          if (!fid) {
            fid = shortId('f');
            fieldIds.set(tpl + '\u0000' + label, fid);
            def.fields.push({ id: fid, label, type: 'text', options: [] });
          }
          vals[cid] = { ...((vals[cid] as object) ?? {}), [fid]: v };
        }
      });
      if (Object.keys(vals).length) c.colvals![p.pid] = { vals };
    });
    if (Object.values(c.papers!).some(p => (p.autoTags as number[]).length)) AUTO_TAG_NAMES.forEach((name, i) => (c.autotagdefs![String(i)] = { name }));
    b.collections = c;
    return { bundle: b };
  },
};
