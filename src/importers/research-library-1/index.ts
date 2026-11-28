// Desktop Research Library folder: library.json (+ papers/*.pdf + .history/events.jsonl).
// papers (built-in rows) + added → papers (origin seed / lookup / manual / pdf); auto-tag indices → names;
// files paths → PDFs uploaded to pdfs/; the old event log → read-only "Imported history".
import type { Collections, Doc } from '../../core/schemas';
import { emptyBundle, textOf, type ImportFile, type ImportedEvent, type Importer } from '../../io/types';
import { AUTO_TAG_NAMES } from './autotags';

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'];

function libraryFile(files: ImportFile[]): ImportFile | undefined {
  return files.filter(f => f.name === 'library.json' || /\.json$/i.test(f.name)).sort((a, b) => a.path.split('/').length - b.path.split('/').length || (a.name === 'library.json' ? -1 : 1))[0];
}

/** Desktop row [pid, date, title, venue, kind, ref, link, autoIdx[]] → canonical paper. */
export function rowToPaper(row: unknown[], extra: { authors?: string[]; src?: string; added?: string } | null): Doc {
  const [pid, date, title, venue, kind, ref, link, auto] = row as [string, string, string, string, string, string, string, number[]];
  const r = String(ref ?? '');
  const doi = /^10\.\d{4,9}\//.test(r) ? r.toLowerCase() : '';
  const arxiv = (doi.match(/^10\.48550\/arxiv\.(\d{4}\.\d{4,5})/) ?? r.match(/^(\d{4}\.\d{4,5})$/))?.[1] ?? '';
  const d = String(date ?? '');
  const y = parseInt(d.slice(0, 4), 10);
  const src = extra?.src ?? '';
  return {
    title: String(title || 'Untitled'),
    date: d,
    year: Number.isFinite(y) ? y : null,
    venue: String(venue ?? ''),
    kind: KINDS.includes(kind) ? kind : 'Other',
    doi,
    arxiv,
    openalexId: /^W\d+$/.test(pid) ? pid : '',
    s2Id: String(pid).startsWith('S2:') ? String(pid).slice(3) : '',
    link: String(link ?? ''),
    authors: extra?.authors ?? [],
    autoTags: Array.isArray(auto) ? auto.filter(i => typeof i === 'number') : [],
    origin: extra ? (src === 'Typed in' ? 'manual' : src === 'From PDF' ? 'pdf' : 'lookup') : 'seed',
    source: src,
    addedAt: extra?.added ?? '',
  };
}

export const importer: Importer = {
  id: 'research-library-1',
  label: 'Research Library desktop folder (library.json)',
  version: 1,
  accepts: { extensions: ['.json', '.pdf', '.jsonl'] },
  async detect(files) {
    const f = libraryFile(files);
    if (!f) return 0;
    const head = (await f.blob.slice(0, 400).text()).replace(/\s+/g, '');
    return head.includes('"schema":"research-library"') ? (files.some(x => /events\.jsonl$/.test(x.path)) ? 1 : 0.95) : 0;
  },
  async parse(files, ctx) {
    const f = libraryFile(files)!;
    const lib = JSON.parse(await textOf(f)) as { schema: string; version: number; collections: Record<string, Record<string, Doc>> };
    if (lib.schema !== 'research-library') throw new Error('Not a desktop library.json');
    if (lib.version > 1) ctx.warn(`Made by a newer desktop app (format v${lib.version}); reading what this importer knows.`);
    const root = dirOf(f.path);
    const src = lib.collections;
    const b = emptyBundle(root.replace(/\/$/, '').split('/').pop() || 'Imported library');
    const c: Collections = { papers: {}, autotagdefs: {}, excluded: {}, papertags: {}, tagdefs: {}, notes: {}, coldefs: {}, colvals: {} };
    AUTO_TAG_NAMES.forEach((name, i) => (c.autotagdefs![String(i)] = { name }));
    for (const [pid, d] of Object.entries(src.papers ?? {})) if (Array.isArray(d.row)) c.papers![pid] = rowToPaper(d.row as unknown[], null);
    for (const [pid, d] of Object.entries(src.added ?? {}))
      if (Array.isArray(d.row) && !c.papers![pid]) c.papers![pid] = rowToPaper(d.row as unknown[], { authors: (d.authors as string[]) ?? [], src: String(d.src ?? ''), added: String(d.added ?? '') });
    for (const [pid, d] of Object.entries(src.excluded ?? {})) c.excluded![pid] = { title: String(d.title ?? ''), date: String(d.date ?? ''), ref: String(d.ref ?? '') };
    for (const [pid, d] of Object.entries(src.papertags ?? {})) if (Array.isArray(d.tags) && d.tags.length) c.papertags![pid] = { tags: d.tags };
    for (const [id, d] of Object.entries(src.tagdefs ?? {})) c.tagdefs![id] = { name: String(d.name), color: Number(d.color) || 0 };
    for (const [pid, d] of Object.entries(src.notes ?? {})) if (String(d.text ?? '').trim()) c.notes![pid] = { text: String(d.text), updated: String(d.updated ?? '') };
    for (const [id, d] of Object.entries(src.coldefs ?? {}))
      c.coldefs![id] = {
        name: String(d.name),
        type: String(d.type),
        options: (d.options as string[]) ?? [],
        fields: ((d.fields as Doc[]) ?? []).map(x => ({ id: String(x.id), label: String(x.label), type: String(x.type || 'text'), options: (x.options as string[]) ?? [] })),
        order: Number(d.order) || 0,
        hidden: !!d.hidden,
      };
    for (const [pid, d] of Object.entries(src.colvals ?? {})) if (d.vals && Object.keys(d.vals).length) c.colvals![pid] = { vals: d.vals };
    // other collections from desktop modules are kept as they are
    const known = new Set(['papers', 'added', 'excluded', 'papertags', 'tagdefs', 'notes', 'coldefs', 'colvals', 'files']);
    for (const [col, docs] of Object.entries(src)) if (!known.has(col)) c[col] = docs;
    b.collections = c;

    // PDFs: files/{pid}.path is relative to the library folder
    const byPath = new Map(files.map(x => [x.path, x]));
    const blobs = new Map<string, Blob>();
    for (const [pid, d] of Object.entries(src.files ?? {})) {
      const ref = root + String(d.path);
      const pf = byPath.get(ref);
      if (!pf) {
        ctx.warn(`PDF not found in the folder: ${d.path}`);
        continue;
      }
      blobs.set(ref, pf.blob);
      b.files.push({ pid, name: String(d.path).split('/').pop()!, sha256: String(d.sha256 ?? ''), size: Number(d.size) || pf.size, ref });
    }
    // old event log → read-only history
    const log = files.find(x => x.path === root + '.history/events.jsonl') ?? files.find(x => /events\.jsonl$/.test(x.path));
    if (log) {
      const ev: ImportedEvent[] = [];
      for (const line of (await textOf(log)).split('\n')) {
        if (!line.trim()) continue;
        try {
          const e = JSON.parse(line) as Record<string, unknown>;
          if (e.op === 'purge') continue;
          ev.push({ t: String(e.t), act: String(e.act), by: String(e.by ?? 'user'), ...(e.label ? { label: String(e.label) } : {}), op: String(e.op), ...(e.col ? { col: String(e.col) } : {}), ...(e.id ? { docId: String(e.id) } : {}), before: e.before ?? null, after: e.after ?? null, ...(e.kind ? { kind: String(e.kind), from: String(e.from ?? ''), to: String(e.to ?? '') } : {}) });
        } catch {
          /* torn line */
        }
      }
      b.history = ev;
    } else ctx.warn('No .history/events.jsonl found: history is not imported (pick the whole folder to include it).');
    return { bundle: b, blobs };
  },
};
