// "Copy shown rows (TSV)": same columns as the desktop app. Tabs/new lines inside a value become spaces.
import { autoTagNames, colDefs, colVal, noteText, paperLink, paperRef, paperTags, valText, type Paper } from '../../core/model';
import type { Collections } from '../../core/schemas';

const cell = (s: string) => s.replace(/[\t\r\n]+/g, ' ');

export function buildTsv(c: Collections, papers: Paper[]): string {
  const cols = colDefs(c);
  const autos = autoTagNames(c);
  const tagName = (t: string) => String(c.tagdefs?.[t]?.name ?? '');
  const head = ['Date', 'Title', 'Venue', 'Kind', 'ID', 'Link', 'My tags', 'Auto tags', ...cols.map(d => d.name), 'My notes'];
  const rows = papers.map(p =>
    [
      p.date,
      p.title,
      p.venue,
      p.kind,
      paperRef(p),
      paperLink(p),
      paperTags(c, p.id).map(tagName).filter(Boolean).join('; '),
      p.autoTags.map(i => autos[i] ?? '').filter(Boolean).join('; '),
      ...cols.map(d => valText(d, colVal(c, p.id, d.id))),
      noteText(c, p.id),
    ]
      .map(cell)
      .join('\t'),
  );
  return [head.join('\t'), ...rows].join('\n');
}
