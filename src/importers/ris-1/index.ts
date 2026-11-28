// RIS (Zotero, Mendeley, EndNote…): TY/TI/AU/PY/DA/JO/T2/DO/UR/AB/KW/ID → papers; KW → my tags.
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';
import { parseRis } from '../../io/formats/ris';
import { metaToPaper } from '../../io/formats/paper';
import { emptyBundle, ext, textOf, type Importer } from '../../io/types';

const KIND: Record<string, string> = { JOUR: 'Journal', JFULL: 'Journal', MGZN: 'Journal', CONF: 'Conference', CPAPER: 'Conference', THES: 'Thesis', UNPB: 'Preprint', PREP: 'Preprint' };

export const importer: Importer = {
  id: 'ris-1',
  label: 'RIS (.ris)',
  version: 1,
  accepts: { extensions: ['.ris', '.txt'], mime: ['application/x-research-info-systems'] },
  async detect(files) {
    const f = files.find(x => ext(x) === '.ris') ?? files.find(x => ext(x) === '.txt');
    if (!f) return 0;
    return /^TY {2}- /m.test(await f.blob.slice(0, 2000).text()) ? (ext(f) === '.ris' ? 1 : 0.6) : 0;
  },
  async parse(files, ctx) {
    const f = files.find(x => ['.ris', '.txt'].includes(ext(x)))!;
    const recs = parseRis(await textOf(f));
    const b = emptyBundle('Imported RIS');
    const c: Collections = { papers: {}, papertags: {}, tagdefs: {} };
    const tags = new Map<string, string>();
    recs.forEach((r, n) => {
      const one = (...ks: string[]) => ks.map(k => r[k]?.[0] ?? '').find(Boolean) ?? '';
      const da = one('DA', 'PY', 'Y1').replace(/\/+$/, '');
      const date = da
        .split('/')
        .filter(Boolean)
        .map((x, i) => (i ? x.padStart(2, '0') : x))
        .join('-');
      const doi = one('DO');
      const p = metaToPaper(
        {
          pid: one('ID').startsWith('rl:') ? one('ID').slice(3) : '',
          title: one('TI', 'T1'),
          date,
          venue: one('JO', 'JF', 'T2', 'BT', 'PB'),
          kind: KIND[one('TY')] ?? (/arxiv/i.test(one('JO', 'T2', 'PB')) ? 'Preprint' : 'Other'),
          doi,
          authors: [...(r.AU ?? []), ...(r.A1 ?? [])].map(a => (a.includes(',') ? a.split(',').slice(1).join(',').trim() + ' ' + a.split(',')[0]!.trim() : a)),
          abstract: one('AB', 'N2'),
          source: 'RIS',
          ...(one('UR') ? { link: one('UR') } : {}),
        },
        n,
      );
      if (!p) return ctx.warn(`Record ${n + 1}: no title, skipped.`);
      c.papers![p.pid] = p.doc;
      const kw = r.KW ?? [];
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
    if (!recs.length) ctx.warn('No RIS records found.');
    b.collections = c;
    return { bundle: b };
  },
};
