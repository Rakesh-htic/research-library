// BibTeX: @article / @inproceedings / @phdthesis / @misc … → papers; keywords → my tags.
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';
import { delatex, parseBibtex } from '../../io/formats/bibtex';
import { metaToPaper } from '../../io/formats/paper';
import { emptyBundle, ext, textOf, type Importer } from '../../io/types';

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const kindOf = (t: string, f: Record<string, string>) =>
  t === 'article' ? (/arxiv/i.test(f.journal ?? '') ? 'Preprint' : 'Journal') : ['inproceedings', 'conference', 'proceedings'].includes(t) ? 'Conference' : ['phdthesis', 'mastersthesis', 'thesis'].includes(t) ? 'Thesis' : f.eprint || /arxiv/i.test(f.archiveprefix ?? f.publisher ?? '') ? 'Preprint' : 'Other';

export const importer: Importer = {
  id: 'bibtex-1',
  label: 'BibTeX (.bib)',
  version: 1,
  accepts: { extensions: ['.bib', '.bibtex', '.txt'], mime: ['application/x-bibtex'] },
  async detect(files) {
    const f = files.find(x => ['.bib', '.bibtex'].includes(ext(x))) ?? files.find(x => ext(x) === '.txt');
    if (!f) return 0;
    return /@\w+\s*\{\s*[^,\s]+,/.test(await f.blob.slice(0, 4000).text()) ? (ext(f) === '.txt' ? 0.6 : 1) : 0;
  },
  async parse(files, ctx) {
    const f = files.find(x => ['.bib', '.bibtex', '.txt'].includes(ext(x)))!;
    const entries = parseBibtex(await textOf(f));
    const b = emptyBundle('Imported BibTeX');
    const c: Collections = { papers: {}, papertags: {}, tagdefs: {} };
    const tags = new Map<string, string>();
    entries.forEach((e, n) => {
      const g = (k: string) => delatex(e.fields[k] ?? '');
      const year = g('year');
      const mo = MONTHS[g('month').slice(0, 3).toLowerCase()] ?? (/^\d{1,2}$/.test(g('month')) ? g('month').padStart(2, '0') : '');
      const p = metaToPaper(
        {
          pid: e.fields.rlid ?? '',
          title: g('title'),
          date: g('date') || (year ? year + (mo ? '-' + mo : '') : ''),
          venue: g('journal') || g('booktitle') || g('school') || g('publisher'),
          kind: kindOf(e.type, Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, delatex(v)]))),
          doi: (e.fields.doi ?? '').trim(),
          arxiv: /arxiv/i.test(e.fields.archiveprefix ?? '') || /^\d{4}\.\d{4,5}/.test(e.fields.eprint ?? '') ? (e.fields.eprint ?? '').trim() : '',
          authors: (e.fields.author ?? '')
            .split(/\s+and\s+/i)
            .map(a => delatex(a))
            .map(a => (a.includes(',') ? a.split(',').slice(1).join(',').trim() + ' ' + a.split(',')[0]!.trim() : a))
            .filter(Boolean),
          abstract: g('abstract'),
          source: 'BibTeX',
          ...(e.fields.url ? { link: e.fields.url.trim() } : {}),
        },
        n,
      );
      if (!p) return ctx.warn(`@${e.type}{${e.key}}: no title, skipped.`);
      c.papers![p.pid] = p.doc;
      const kw = g('keywords').split(/[;,]\s*/).map(x => x.trim()).filter(Boolean);
      if (kw.length)
        c.papertags![p.pid] = {
          tags: kw.map(k => {
            let id = tags.get(k.toLowerCase());
            if (!id) {
              id = shortId('t');
              tags.set(k.toLowerCase(), id);
              c.tagdefs![id] = { name: k, color: (tags.size - 1) % 8 };
            }
            return id;
          }),
        };
    });
    if (!entries.length) ctx.warn('No BibTeX entries found.');
    b.collections = c;
    return { bundle: b };
  },
};
