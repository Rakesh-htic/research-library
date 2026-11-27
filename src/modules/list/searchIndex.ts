// Builds one SearchRec per paper (lower-cased text), so a query over 5000 papers stays < 100 ms.
import { autoTagNames, colDefs, isAdded, noteText, paperRef, paperTags, toPaper, valText, fieldText, type Paper } from '../../core/model';
import type { Collections } from '../../core/schemas';
import type { SearchFieldDef } from '../types';
import type { SearchRec } from './query';

export type Indexed = { p: Paper; r: SearchRec };

export function buildIndex(c: Collections, extra: SearchFieldDef[] = []): Indexed[] {
  const tagName = new Map(Object.entries(c.tagdefs ?? {}).map(([id, d]) => [id, String(d.name ?? '').toLowerCase()]));
  const autos = autoTagNames(c);
  const cols = colDefs(c);
  const files = c.files ?? {};
  const out = c.excluded ?? {};
  const hl = new Set(Object.values(c.annotations ?? {}).map(a => String(a.pid ?? '')));
  const res: Indexed[] = [];
  for (const [pid, d] of Object.entries(c.papers ?? {})) {
    const p = toPaper(pid, d);
    const myTags = paperTags(c, pid)
      .map(t => tagName.get(t))
      .filter((x): x is string => !!x);
    const tags = [...myTags, ...p.autoTags.map(i => (autos[i] ?? '').toLowerCase()).filter(Boolean)];
    const note = noteText(c, pid).toLowerCase();
    const colMap = new Map<string, { type: string; text: string; raw: unknown }>();
    const colTexts: string[] = [];
    const vals = (c.colvals?.[pid]?.vals ?? {}) as Record<string, unknown>;
    for (const def of cols) {
      const raw = vals[def.id];
      const text = valText(def, raw).toLowerCase();
      colMap.set(def.name.toLowerCase(), { type: def.type, text, raw });
      if (text) colTexts.push(text);
      if (def.type === 'template' && raw && typeof raw === 'object')
        for (const f of def.fields) {
          const t = fieldText(f, (raw as Record<string, unknown>)[f.id]).toLowerCase();
          colMap.set(`${def.name} › ${f.label}`.toLowerCase(), { type: f.type, text: t, raw: (raw as Record<string, unknown>)[f.id] });
        }
    }
    const ref = [paperRef(p), p.doi, p.arxiv, p.openalexId, p.s2Id, pid].join(' ').toLowerCase();
    const title = p.title.toLowerCase();
    const venue = p.venue.toLowerCase();
    const authors = p.authors.join('; ').toLowerCase();
    const abstract = p.abstract.toLowerCase();
    const more = extra.map(f => f.text(p, c).toLowerCase()).join(' ');
    const has = new Set<string>();
    if (note.trim()) has.add('notes');
    if (pid in files) has.add('pdf');
    if (myTags.length) has.add('tags');
    if (abstract) has.add('abstract');
    if (hl.has(pid)) has.add('highlights');
    if (colTexts.length) has.add('cols');
    const is = new Set<string>();
    if (isAdded(p)) is.add('added');
    if (pid in out) {
      is.add('excluded');
      is.add('notrequired');
    }
    if (myTags.length) is.add('tagged');
    res.push({
      p,
      r: {
        title,
        venue,
        authors,
        ref,
        abstract,
        note,
        tags,
        kind: p.kind.toLowerCase(),
        year: p.year,
        cols: colMap,
        all: [title, venue, ref, authors, abstract, tags.join(' '), note, colTexts.join(' '), more].join('\n'),
        has,
        is,
      },
    });
  }
  return res;
}
