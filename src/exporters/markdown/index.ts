// Markdown: one file per paper (metadata, abstract, notes, columns, highlights), zipped with an index.
import { strToU8, zipSync } from 'fflate';
import { colDefs, colVal, fieldText, isEmptyVal, noteText, paperLink, paperTags, toPaper, valText } from '../../core/model';
import type { Collections } from '../../core/schemas';
import { annotationsOf } from '../../modules/pdf/annotations';
import { baseName } from '../../modules/pdf/naming';
import type { Exporter } from '../../io/types';

export function paperMarkdown(c: Collections, pid: string): string {
  const p = toPaper(pid, c.papers![pid]!);
  const tags = paperTags(c, pid).map(t => String(c.tagdefs?.[t]?.name ?? '')).filter(Boolean);
  const out = [`# ${p.title}`, ''];
  const meta: [string, string][] = [
    ['Date', p.date],
    ['Venue', p.venue],
    ['Kind', p.kind],
    ['Authors', p.authors.join(', ')],
    ['DOI', p.doi],
    ['arXiv', p.arxiv],
    ['Link', paperLink(p)],
    ['Tags', tags.join(', ')],
    ['Not required', c.excluded?.[pid] ? 'yes' : ''],
  ];
  for (const [k, v] of meta) if (v) out.push(`- **${k}:** ${v}`);
  if (p.abstract) out.push('', '## Abstract', '', p.abstract);
  const note = noteText(c, pid);
  if (note.trim()) out.push('', '## My notes', '', note);
  const cols = colDefs(c).filter(d => !isEmptyVal(d, colVal(c, pid, d.id)));
  if (cols.length) {
    out.push('', '## My columns', '');
    for (const d of cols) {
      const v = colVal(c, pid, d.id);
      if (d.type === 'template') {
        out.push(`### ${d.name}`, '');
        for (const f of d.fields) {
          const t = fieldText(f, (v as Record<string, unknown>)[f.id]);
          if (t) out.push(f.type === 'text' ? `**${f.label}:**\n\n${t}\n` : `- **${f.label}:** ${t}`);
        }
      } else out.push(d.type === 'text' ? `**${d.name}:**\n\n${valText(d, v)}\n` : `- **${d.name}:** ${valText(d, v)}`);
    }
  }
  const anns = annotationsOf(c, pid);
  if (anns.length) {
    out.push('', '## Highlights', '');
    for (const a of anns) out.push(`- **p. ${a.page}** (${a.color}) > ${a.quote}` + (a.comment.trim() ? `\n  ${a.comment.trim().replace(/\n/g, '\n  ')}` : ''));
  }
  return out.join('\n') + '\n';
}

export const exporter: Exporter = {
  id: 'markdown',
  label: 'Markdown (one file per paper, zip)',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    const files: Record<string, Uint8Array> = {};
    const index = [`# ${ctx.name}`, ''];
    const used = new Set<string>();
    for (const pid of ctx.pids) {
      if (!c.papers?.[pid]) continue;
      const p = toPaper(pid, c.papers[pid]!);
      let name = baseName({ date: p.date, title: p.title, venue: p.venue, ref: pid });
      for (let n = 2; used.has(name); n++) name = name.replace(/_\d+$/, '') + '_' + n;
      used.add(name);
      files[`papers/${name}.md`] = strToU8(paperMarkdown(c, pid));
      index.push(`- [${p.title}](papers/${name}.md) (${p.date || 'n.d.'})`);
    }
    files['README.md'] = strToU8(index.join('\n') + '\n');
    return { filename: ctx.name.replace(/[^\w.-]+/g, '_') + '-markdown.zip', blob: new Blob([zipSync(files)], { type: 'application/zip' }) };
  },
};
