// CSV with every field + my columns (template labels flattened as "Template › Label") + notes as Markdown.
import { autoTagNames, colDefs, colVal, fieldText, noteText, paperTags, toPaper, valText } from '../../core/model';
import type { Collections } from '../../core/schemas';
import { toDelimited } from '../../io/formats/csv';
import type { Exporter } from '../../io/types';

export function csvRows(c: Collections, pids: string[]): string[][] {
  const cols = colDefs(c);
  const autos = autoTagNames(c);
  const head = ['Paper ID', 'Date', 'Title', 'Venue', 'Kind', 'DOI', 'arXiv', 'Link', 'Authors', 'Abstract', 'Not required', 'My tags', 'Auto tags'];
  for (const d of cols) {
    if (d.type === 'template') d.fields.forEach(f => head.push(`${d.name} › ${f.label}`));
    else head.push(d.name);
  }
  head.push('My notes');
  const rows = pids
    .filter(pid => c.papers?.[pid])
    .map(pid => {
      const p = toPaper(pid, c.papers![pid]!);
      const r = [pid, p.date, p.title, p.venue, p.kind, p.doi, p.arxiv, p.link, p.authors.join('; '), p.abstract, c.excluded?.[pid] ? 'yes' : '', paperTags(c, pid).map(t => String(c.tagdefs?.[t]?.name ?? '')).filter(Boolean).join('; '), p.autoTags.map(i => autos[i] ?? '').filter(Boolean).join('; ')];
      for (const d of cols) {
        const v = colVal(c, pid, d.id);
        if (d.type === 'template') d.fields.forEach(f => r.push(fieldText(f, (v as Record<string, unknown> | undefined)?.[f.id])));
        else r.push(valText(d, v));
      }
      r.push(noteText(c, pid));
      return r;
    });
  return [head, ...rows];
}

export const exporter: Exporter = {
  id: 'csv',
  label: 'CSV (spreadsheet)',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    return { filename: ctx.name.replace(/[^\w.-]+/g, '_') + '.csv', blob: new Blob(['\uFEFF' + toDelimited(csvRows(c, ctx.pids))], { type: 'text/csv' }) };
  },
};
