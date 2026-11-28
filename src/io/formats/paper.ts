// Metadata → canonical paper doc + pid (shared by CSV / BibTeX / RIS importers).
import { cleanDoi, safeId, arxivOf } from '../../modules/add_paper/lookup';
import type { Doc } from '../../core/schemas';

export type Meta = { pid?: string; title: string; date?: string; venue?: string; kind?: string; doi?: string; arxiv?: string; link?: string; authors?: string[]; abstract?: string; source: string };
const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'];

export function metaToPaper(m: Meta, n: number): { pid: string; doc: Doc } | null {
  const title = (m.title ?? '').trim();
  if (!title) return null;
  let doi = m.doi ? cleanDoi(m.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')) : '';
  let arxiv = (m.arxiv ?? '').replace(/^arxiv:/i, '').replace(/v\d+$/, '').trim();
  if (!doi && arxiv) doi = '10.48550/arxiv.' + arxiv;
  if (!arxiv) arxiv = arxivOf(doi);
  const pid = m.pid && m.pid.trim() ? m.pid.trim() : doi ? 'DOI:' + safeId(doi) : 'M:imp' + Date.now().toString(36) + n;
  const date = (m.date ?? '').trim();
  const y = parseInt(date.slice(0, 4), 10);
  const doc: Doc = {
    title,
    date,
    year: Number.isFinite(y) ? y : null,
    venue: (m.venue ?? '').trim(),
    kind: KINDS.includes(m.kind ?? '') ? m.kind : 'Other',
    doi,
    arxiv,
    openalexId: /^W\d+$/.test(pid) ? pid : '',
    s2Id: pid.startsWith('S2:') ? pid.slice(3) : '',
    link: m.link ?? (doi ? 'https://doi.org/' + doi : ''),
    authors: m.authors ?? [],
    autoTags: [],
    origin: 'import',
    source: m.source,
    addedAt: new Date().toISOString(),
  };
  if (m.abstract?.trim()) doc.abstract = m.abstract.trim();
  return { pid, doc };
}
