// RIS (for Zotero / Mendeley / EndNote). ID "rl:<pid>" keeps the paper id for exact re-import.
import { toPaper } from '../../core/model';
import { writeRis } from '../../io/formats/ris';
import type { Exporter } from '../../io/types';

const TY: Record<string, string> = { Journal: 'JOUR', Conference: 'CONF', Thesis: 'THES', Preprint: 'UNPB', Other: 'GEN' };

export const exporter: Exporter = {
  id: 'ris',
  label: 'RIS',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    const recs = ctx.pids
      .filter(pid => c.papers?.[pid])
      .map(pid => {
        const p = toPaper(pid, c.papers![pid]!);
        const tags = ((c.papertags?.[pid]?.tags as string[]) ?? []).map(t => String(c.tagdefs?.[t]?.name ?? '')).filter(Boolean);
        return { TY: [TY[p.kind] ?? 'GEN'], ID: ['rl:' + pid], TI: [p.title], AU: p.authors, DA: [p.date.replace(/-/g, '/')], JO: [p.venue], DO: [p.doi], UR: [p.link], AB: [p.abstract], KW: tags };
      });
    return { filename: ctx.name.replace(/[^\w.-]+/g, '_') + '.ris', blob: new Blob([writeRis(recs)], { type: 'application/x-research-info-systems' }) };
  },
};
