// Offline page backup ("Export backup"): {format:"icl-backup-1", out, ptags, tdefs, notes, cdefs, cvals, added}.
// It has no built-in rows: merge it into a database that has the papers (e.g. an imported desktop library).
import type { Collections, Doc } from '../../core/schemas';
import { emptyBundle, ext, textOf, type Importer } from '../../io/types';
import { rowToPaper } from '../research-library-1';
import { AUTO_TAG_NAMES } from '../research-library-1/autotags';

type Backup = { format: string; exported?: string; out?: string[]; ptags?: [string, string[]][]; tdefs?: [string, Doc][]; notes?: [string, string][]; cdefs?: [string, Doc][]; cvals?: [string, Record<string, unknown>][]; added?: [string, Doc][] };

export const importer: Importer = {
  id: 'icl-backup-1',
  label: 'Offline page backup (icl-backup-1)',
  version: 1,
  accepts: { extensions: ['.json'] },
  async detect(files) {
    const f = files.find(x => ext(x) === '.json');
    if (!f) return 0;
    return (await f.blob.slice(0, 4000).text()).replace(/\s+/g, '').includes('"format":"icl-backup-1"') ? 1 : 0;
  },
  async parse(files, ctx) {
    const f = files.find(x => ext(x) === '.json')!;
    const j = JSON.parse(await textOf(f)) as Backup;
    if (j.format !== 'icl-backup-1') throw new Error('Not an icl-backup-1 file');
    const b = emptyBundle('Imported backup');
    const c: Collections = { papers: {}, autotagdefs: {}, excluded: {}, papertags: {}, tagdefs: {}, notes: {}, coldefs: {}, colvals: {} };
    AUTO_TAG_NAMES.forEach((name, i) => (c.autotagdefs![String(i)] = { name }));
    for (const [pid, d] of j.added ?? []) if (Array.isArray(d.row)) c.papers![pid] = rowToPaper(d.row as unknown[], { authors: (d.authors as string[]) ?? [], src: String(d.src ?? ''), added: String(d.added ?? '') });
    for (const pid of j.out ?? []) c.excluded![pid] = { title: '', date: '', ref: '' };
    for (const [pid, t] of j.ptags ?? []) if (t?.length) c.papertags![pid] = { tags: t };
    for (const [id, v] of j.tdefs ?? []) c.tagdefs![id] = { name: String(v.name), color: Number(v.color) || 0 };
    for (const [pid, t] of j.notes ?? []) if (String(t).trim()) c.notes![pid] = { text: String(t), updated: j.exported ?? '' };
    for (const [id, v] of j.cdefs ?? []) c.coldefs![id] = { options: [], fields: [], order: 0, hidden: false, ...v };
    for (const [pid, v] of j.cvals ?? []) if (v && Object.keys(v).length) c.colvals![pid] = { vals: v };
    b.collections = c;
    const own = new Set(Object.keys(c.papers!));
    const refs = new Set([...(j.out ?? []), ...(j.ptags ?? []).map(x => x[0]), ...(j.notes ?? []).map(x => x[0]), ...(j.cvals ?? []).map(x => x[0])]);
    const missing = [...refs].filter(p => !own.has(p)).length;
    if (missing) ctx.warn(`${missing} papers are referred to but not in this backup (the built-in list). Merge it into a database that has them.`);
    return { bundle: b };
  },
};
