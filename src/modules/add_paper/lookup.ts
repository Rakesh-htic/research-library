// Paper lookup, ported from the desktop add_paper module.
//   OpenAlex (DOI / W-id / title search) → Crossref (DOI) → DataCite (arXiv 10.48550/arXiv.* and other DOIs)
// All three allow browser CORS. OpenAlex gets mailto= (polite pool) when an email is set.
import type { Op } from '../../core/engine';
import type { Collections, Doc } from '../../core/schemas';

export const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'] as const;
const OA = 'https://api.openalex.org/';
const SEL = 'id,doi,title,display_name,publication_date,publication_year,type,primary_location,authorships,abstract_inverted_index';

/** A lookup result (editable card). */
export type Candidate = {
  pid: string;
  date: string;
  title: string;
  venue: string;
  kind: string;
  id: string; // DOI / arXiv / ID
  link: string;
  authors: string[];
  abstract: string;
  src: string;
  ok: boolean;
  score?: number;
};

// ---------- input parsing ----------
export const cleanDoi = (d: string) =>
  decodeURIComponent(d)
    .replace(/[.,;)\]}>"']+$/, '')
    .replace(/\.pdf$/i, '')
    .toLowerCase();

export type Parsed = { k: 'doi' | 'oa' | 'title'; v: string };
export function parse(line: string): Parsed | null {
  const s = line.trim();
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i) || s.match(/^(?:arxiv\s*:?\s*)?(\d{4}\.\d{4,5})(?:v\d+)?$/i))) return { k: 'doi', v: '10.48550/arxiv.' + m[1] };
  if ((m = s.match(/\b(10\.\d{4,9}\/\S+)/))) return { k: 'doi', v: cleanDoi(m[1]!) };
  if ((m = s.match(/openalex\.org\/(W\d+)/i) || s.match(/^(W\d{5,})$/i))) return { k: 'oa', v: m[1]!.toUpperCase() };
  return { k: 'title', v: s.replace(/\s+/g, ' ').slice(0, 300) };
}

// ---------- abstracts ----------
/** OpenAlex abstract_inverted_index {word: [positions]} → text. */
export function invertedToText(inv: unknown): string {
  if (!inv || typeof inv !== 'object') return '';
  const words: string[] = [];
  for (const [w, pos] of Object.entries(inv as Record<string, number[]>)) for (const p of pos) words[p] = w;
  return words.filter(w => w !== undefined).join(' ').replace(/\s+/g, ' ').trim();
}
/** Crossref JATS abstract → plain text. */
export function stripJats(s: unknown): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(/<jats:title>[^<]*<\/jats:title>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^abstract\s*[:.]?\s*/i, '');
}

// ---------- transport ----------
export class LookupError extends Error {
  constructor(
    message: string,
    readonly code: 'offline' | 'http',
    readonly status?: number,
  ) {
    super(message);
  }
}
export type Fetcher = (url: string) => Promise<unknown>;

export function makeFetcher(email = ''): Fetcher {
  return async url => {
    const u = email && url.startsWith(OA) ? url + (url.includes('?') ? '&' : '?') + 'mailto=' + encodeURIComponent(email) : url;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    let r: Response;
    try {
      r = await fetch(u, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    } catch {
      throw new LookupError('No connection for lookups', 'offline');
    } finally {
      clearTimeout(t);
    }
    if (r.status === 404) return null;
    if (!r.ok) throw new LookupError(`The lookup service answered with an error (${r.status}). Try again in a minute.`, 'http', r.status);
    return r.json();
  };
}
const norm = (j: unknown) => {
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  return (o.error || o.errors) && !o.id && !o.data && !o.message && !o.results ? null : o;
};

// ---------- sources → candidates ----------
export const safeId = (s: string) => s.replace(/[^A-Za-z0-9_\-.~:@+]/g, '~').slice(0, 190);
const pad = (p?: unknown[]) =>
  p && p.length
    ? [p[0], p[1], p[2]]
        .filter(x => x != null)
        .map((x, i) => (i ? String(x).padStart(2, '0') : String(x)))
        .join('-')
    : '';

function kindOA(t = '', s = '', raw = ''): string {
  if (t === 'preprint' || s === 'repository' || /posted-content/.test(raw)) return 'Preprint';
  if (t === 'dissertation') return 'Thesis';
  if (s === 'conference' || /proceedings/.test(raw) || t === 'conference-paper') return 'Conference';
  if (s === 'journal' || ['article', 'review', 'letter'].includes(t)) return 'Journal';
  return 'Other';
}
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function fromOA(w: J): Candidate {
  const pl = w.primary_location ?? {};
  const so = pl.source ?? {};
  const doi = String(w.doi ?? '').replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
  const pid = String(w.id ?? '').replace(/^https?:\/\/openalex\.org\//i, '');
  return {
    pid,
    date: w.publication_date || String(w.publication_year ?? ''),
    title: w.title || w.display_name || '',
    venue: so.display_name || pl.raw_source_name || '',
    kind: kindOA(w.type, so.type, pl.raw_type),
    id: doi || pid,
    link: doi ? 'https://doi.org/' + doi : pl.landing_page_url || 'https://openalex.org/' + pid,
    authors: (w.authorships ?? []).map((a: J) => a?.author?.display_name).filter(Boolean),
    abstract: invertedToText(w.abstract_inverted_index),
    src: 'OpenAlex',
    ok: true,
  };
}
export function fromCR(m: J): Candidate {
  const doi = String(m.DOI ?? '').toLowerCase();
  const dp = (m['published-print'] || m['published-online'] || m.issued || m.created || {})['date-parts'];
  const t = m.type || '';
  return {
    pid: 'DOI:' + safeId(doi),
    date: pad(dp && dp[0]),
    title: (m.title ?? [])[0] || '',
    venue: (m['container-title'] ?? [])[0] || '',
    kind: t === 'journal-article' ? 'Journal' : t === 'proceedings-article' ? 'Conference' : t === 'posted-content' ? 'Preprint' : t === 'dissertation' ? 'Thesis' : 'Other',
    id: doi,
    link: 'https://doi.org/' + doi,
    authors: (m.author ?? []).map((a: J) => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean),
    abstract: stripJats(m.abstract),
    src: 'Crossref',
    ok: true,
  };
}
export function fromDC(d: J): Candidate {
  const a = d.attributes ?? {};
  const doi = String(a.doi ?? d.id ?? '').toLowerCase();
  const g = (a.types ?? {}).resourceTypeGeneral ?? '';
  const dt = (a.dates ?? []).find((x: J) => /Issued|Submitted|Available/.test(x.dateType));
  const desc = (a.descriptions ?? []).find((x: J) => x.descriptionType === 'Abstract');
  return {
    pid: 'DOI:' + safeId(doi),
    date: String((dt && dt.date) || a.published || a.publicationYear || '').slice(0, 10),
    title: ((a.titles ?? [])[0] ?? {}).title || '',
    venue: typeof a.publisher === 'string' ? a.publisher : a.publisher?.name || '',
    kind: g === 'Preprint' || doi.startsWith('10.48550/') ? 'Preprint' : g === 'Dissertation' ? 'Thesis' : g === 'JournalArticle' ? 'Journal' : g === 'ConferencePaper' ? 'Conference' : 'Other',
    id: doi,
    link: 'https://doi.org/' + doi,
    authors: (a.creators ?? []).map((c: J) => c.name).filter(Boolean),
    abstract: desc ? String(desc.description ?? '').replace(/\s+/g, ' ').trim() : '',
    src: 'DataCite',
    ok: true,
  };
}

const words = (s: string) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(w => w.length > 2 || /^\d+$/.test(w)); // numbers count: "Part 1" ≠ "Part 2"
/** Title similarity: word-set overlap / max size (desktop sim). */
export function sim(a: string, b: string): number {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach(w => B.has(w) && n++);
  return n / Math.max(A.size, B.size);
}
export const normTitle = (s: string) => words(s).join(' ');

export function makeLookup(get: Fetcher) {
  const byOA = async (w: string) => {
    const j = norm(await get(OA + 'works/' + w + '?select=' + SEL));
    return j && j.id ? [fromOA(j)] : [];
  };
  const byDoi = async (doi: string): Promise<Candidate[]> => {
    const c = await byOA('doi:' + encodeURI(doi));
    if (c.length) return c;
    let j = norm(await get('https://api.crossref.org/works/' + encodeURI(doi)));
    if (j && j.message && (j.message as J).DOI) return [fromCR(j.message as J)];
    j = norm(await get('https://api.datacite.org/dois/' + encodeURI(doi)));
    if (j && j.data) return [fromDC(j.data as J)];
    return [];
  };
  const byTitle = async (q: string): Promise<Candidate[]> => {
    const e = encodeURIComponent(q.replace(/[,:;|!()[\]"]/g, ' ').replace(/\s+/g, ' ').trim());
    let j = norm(await get(OA + 'works?filter=title.search:' + e + '&per-page=6&select=' + SEL));
    let r = ((j && j.results) as J[]) || [];
    if (!r.length) {
      j = norm(await get(OA + 'works?search=' + e + '&per-page=6&select=' + SEL));
      r = ((j && j.results) as J[]) || [];
    }
    return r
      .map(fromOA)
      .map(c => ({ ...c, score: sim(q, c.title) }))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  };
  const lookup = (q: string): Promise<Candidate[]> => {
    const p = parse(q);
    return !p ? Promise.resolve([]) : p.k === 'doi' ? byDoi(p.v) : p.k === 'oa' ? byOA(p.v) : byTitle(p.v);
  };
  /** Abstract for an existing paper: OpenAlex (W-id or DOI) → Crossref (DOI). */
  const abstractFor = async (p: { id: string; doi: string; openalexId: string }): Promise<string> => {
    const w = p.openalexId || (/^W\d+$/.test(p.id) ? p.id : '');
    if (w || p.doi) {
      const j = norm(await get(OA + 'works/' + (w || 'doi:' + encodeURI(p.doi)) + '?select=abstract_inverted_index'));
      const t = j ? invertedToText(j.abstract_inverted_index) : '';
      if (t) return t;
    }
    if (p.doi) {
      const j = norm(await get('https://api.crossref.org/works/' + encodeURI(p.doi)));
      const t = j && j.message ? stripJats((j.message as J).abstract) : '';
      if (t) return t;
    }
    return '';
  };
  return { lookup, byDoi, byOA, byTitle, abstractFor };
}

// ---------- duplicates + adding ----------
type PaperIndex = { pid: string; doi: string; arxiv: string; oa: string; title: string }[];
export function paperIndex(c: Collections): PaperIndex {
  return Object.entries(c.papers ?? {}).map(([pid, d]) => ({
    pid,
    doi: String(d.doi ?? '').toLowerCase(),
    arxiv: String(d.arxiv ?? '').toLowerCase(),
    oa: String(d.openalexId ?? '').toUpperCase(),
    title: normTitle(String(d.title ?? '')),
  }));
}
/** Same pid, same DOI, same arXiv / OpenAlex id, or same normalised title (> 12 chars). */
export function dupOf(c: Candidate | null, idx: PaperIndex): string | null {
  if (!c) return null;
  const id = (c.id || '').toLowerCase();
  const t = normTitle(c.title);
  const arx = arxivOf(id);
  const oa = /^W\d+$/i.test(c.pid) ? c.pid.toUpperCase() : '';
  const hit = idx.find(r => r.pid === c.pid || (id && r.doi === id) || (arx && r.arxiv === arx) || (oa && r.oa === oa) || (t.length > 12 && r.title === t));
  return hit ? hit.pid : null;
}
export const arxivOf = (doi: string) => (doi.match(/^10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i)?.[1] ?? '');

/** Candidate → canonical paper doc + pid (desktop addCandidate). n keeps typed-in ids unique in a batch. */
export function candidateToPaper(c: Candidate, taken: Set<string>, n = 0, now = new Date()): { pid: string; doc: Doc } | null {
  if (!String(c.title || '').trim()) return null;
  const id = String(c.id || '').trim();
  const doiM = id.match(/^(10\.\d{4,9}\/\S+)$/);
  const doi = doiM ? cleanDoi(doiM[1]!) : '';
  let pid = c.pid && !c.pid.startsWith('M:') ? c.pid : doi ? 'DOI:' + safeId(doi) : 'M:' + now.getTime().toString(36) + n;
  if (taken.has(pid)) pid = 'M:' + now.getTime().toString(36) + n;
  const date = String(c.date || '').trim();
  const y = parseInt(date.slice(0, 4), 10);
  const doc: Doc = {
    title: c.title.trim(),
    date,
    year: Number.isFinite(y) ? y : null,
    venue: String(c.venue || '').trim(),
    kind: (KINDS as readonly string[]).includes(c.kind) ? c.kind : 'Other',
    doi,
    arxiv: arxivOf(doi),
    openalexId: /^W\d+$/.test(pid) ? pid : '',
    s2Id: '',
    link: doi ? 'https://doi.org/' + doi : c.link || (/^W\d+$/.test(pid) ? 'https://openalex.org/' + pid : ''),
    authors: c.authors ?? [],
    autoTags: [],
    origin: c.src === 'Typed in' ? 'manual' : c.src === 'From PDF' ? 'pdf' : 'lookup',
    source: c.src || '',
    addedAt: now.toISOString(),
  };
  if (c.abstract) doc.abstract = c.abstract;
  return { pid, doc };
}

/** Ops to add several candidates in one action; skips duplicates. */
export function addCandidatesOps(c: Collections, cands: Candidate[]): { ops: Op[]; pids: string[]; byIndex: (string | null)[] } {
  const idx = paperIndex(c);
  const taken = new Set(Object.keys(c.papers ?? {}));
  const ops: Op[] = [];
  const pids: string[] = [];
  const byIndex: (string | null)[] = [];
  cands.forEach((cand, n) => {
    byIndex.push(null);
    if (dupOf(cand, idx)) return;
    const r = candidateToPaper(cand, taken, n);
    if (!r) return;
    byIndex[n] = r.pid;
    taken.add(r.pid);
    idx.push({ pid: r.pid, doi: String(r.doc.doi), arxiv: String(r.doc.arxiv), oa: String(r.doc.openalexId), title: normTitle(String(r.doc.title)) });
    ops.push({ op: 'set', col: 'papers', id: r.pid, doc: r.doc });
    pids.push(r.pid);
  });
  return { ops, pids, byIndex };
}

export const blankCandidate = (q = ''): Candidate => {
  const p = q ? parse(q) : null;
  return { pid: '', date: '', title: p && p.k === 'title' ? p.v : '', venue: '', kind: 'Journal', id: p && p.k !== 'title' ? p.v : '', link: '', authors: [], abstract: '', src: 'Typed in', ok: true };
};
