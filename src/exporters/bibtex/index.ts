// BibTeX of the whole database or the current filter. `rlid` keeps the paper id for exact re-import.
import { toPaper } from '../../core/model';
import { writeBibtex, type BibEntry } from '../../io/formats/bibtex';
import type { Exporter } from '../../io/types';

const TYPE: Record<string, string> = { Journal: 'article', Conference: 'inproceedings', Thesis: 'phdthesis', Preprint: 'misc', Other: 'misc' };

export const exporter: Exporter = {
  id: 'bibtex',
  label: 'BibTeX',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    const used = new Set<string>();
    const entries: BibEntry[] = ctx.pids
      .filter(pid => c.papers?.[pid])
      .map(pid => {
        const p = toPaper(pid, c.papers![pid]!);
        const last = (p.authors[0] ?? 'anon').split(' ').pop()!.replace(/[^A-Za-z]/g, '').toLowerCase() || 'anon';
        let key = `${last}${p.year ?? ''}${(p.title.match(/[A-Za-z]{4,}/) ?? ['x'])[0].toLowerCase()}`;
        for (let n = 2; used.has(key); n++) key = key.replace(/_\d+$/, '') + '_' + n;
        used.add(key);
        const tags = ((c.papertags?.[pid]?.tags as string[]) ?? []).map(t => String(c.tagdefs?.[t]?.name ?? '')).filter(Boolean);
        const venueKey = p.kind === 'Conference' ? 'booktitle' : p.kind === 'Thesis' ? 'school' : 'journal';
        return {
          type: TYPE[p.kind] ?? 'misc',
          key,
          fields: {
            title: p.title,
            author: p.authors.join(' and '),
            [venueKey]: p.venue,
            year: p.year ? String(p.year) : '',
            date: p.date,
            doi: p.doi,
            ...(p.arxiv ? { eprint: p.arxiv, archiveprefix: 'arXiv' } : {}),
            url: p.link,
            abstract: p.abstract,
            keywords: tags.join(', '),
            rlid: pid,
          },
        };
      });
    return { filename: ctx.name.replace(/[^\w.-]+/g, '_') + '.bib', blob: new Blob([writeBibtex(entries)], { type: 'application/x-bibtex' }) };
  },
};
