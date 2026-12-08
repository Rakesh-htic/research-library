// Which paper is this PDF? (port of the desktop pdf module)
//   1. local: DOI, then arXiv id, then title similarity ≥ 0.9 or the title found AS A PHRASE in page-1 text
//      (words in order; a related paper's abstract often holds all the words of another title)
//   2. online: look up DOIs / arXiv / title; a candidate "fits" when its title is in the PDF text
import { sim, type Candidate } from '../add_paper/lookup';
import type { Collections } from '../../core/schemas';

export type PdfInfo = { name: string; size: number; hash: string; dois: string[]; arxiv: string; title: string; text: string; pages: number; error: string };

const words = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(w => w.length > 2);
const norm = (s: string) => words(s).join(' ');

/** Share of the title's words found in the text. */
export function inText(title: string, text: string): number {
  const w = words(title);
  if (w.length < 3) return 0;
  const T = ' ' + norm(text) + ' ';
  return w.filter(x => T.includes(' ' + x + ' ')).length / w.length;
}

/** Share of the title found as one run of consecutive words in the text (0..1). Tolerates a broken line or two. */
export function phraseIn(title: string, text: string): number {
  const w = norm(title).split(' ').filter(Boolean);
  if (w.length < 3) return 0;
  const t = norm(text).split(' ').filter(Boolean);
  let best = 0;
  for (let i = 0; i < t.length && best < w.length; i++) {
    for (let j = 0; j < w.length; j++) {
      if (t[i] !== w[j]) continue;
      let k = 0;
      while (i + k < t.length && j + k < w.length && t[i + k] === w[j + k]) k++;
      if (k > best) best = k;
    }
  }
  return best / w.length;
}

export function localMatch(info: PdfInfo, c: Collections): string | null {
  const dois = new Set(info.dois);
  const papers = Object.entries(c.papers ?? {});
  for (const [pid, d] of papers) {
    const doi = String(d.doi ?? '').toLowerCase();
    if (doi && dois.has(doi)) return pid;
    const arx = String(d.arxiv ?? '');
    if (info.arxiv && (arx === info.arxiv || doi.includes(info.arxiv))) return pid;
  }
  const head = (info.text || '').slice(0, 2500);
  let best: string | null = null;
  let bs = 0;
  for (const [pid, d] of papers) {
    const t = String(d.title ?? '');
    const s = Math.max(info.title ? sim(t, info.title) : 0, t.length > 25 ? phraseIn(t, head) : 0);
    if (s > bs) {
      bs = s;
      best = pid;
    }
  }
  return bs >= 0.9 ? best : null;
}

/** Does an online candidate belong to this PDF? */
export function fits(cand: Candidate, info: PdfInfo): boolean {
  return info.text && info.text.length > 200 ? phraseIn(cand.title, info.text.slice(0, 6000)) >= 0.75 || (!!info.title && sim(cand.title, info.title) >= 0.85) : !!info.title && sim(cand.title, info.title) >= 0.8;
}

/** Paper id that already has this exact file (same SHA-256). */
export function byHash(c: Collections, hash: string): string | null {
  for (const [pid, d] of Object.entries(c.files ?? {})) if (d && d.sha256 === hash) return pid;
  return null;
}

/** Queries for an online lookup, most specific first. */
export const lookupQueries = (info: PdfInfo) => [...info.dois.slice(0, 4), info.arxiv ? 'arXiv:' + info.arxiv : '', info.title].filter(Boolean);

/** Is this PDF really that paper? Same DOI / arXiv id, or the paper's title on the first pages. */
export type Fit = { ok: boolean; reason: string; pdfTitle: string };
export function checkFit(info: PdfInfo, paper: { title?: unknown; doi?: unknown; arxiv?: unknown }): Fit {
  const title = String(paper.title ?? '');
  const doi = String(paper.doi ?? '').toLowerCase();
  const arx = String(paper.arxiv ?? '');
  const pdfTitle = info.title || '';
  if (doi && info.dois.includes(doi)) return { ok: true, reason: 'Same DOI', pdfTitle };
  if (info.arxiv && (arx === info.arxiv || doi.includes(info.arxiv.toLowerCase()))) return { ok: true, reason: 'Same arXiv id', pdfTitle };
  const head = (info.text || '').slice(0, 6000);
  if ((title.length > 15 && phraseIn(title, head) >= 0.8) || (pdfTitle && sim(title, pdfTitle) >= 0.85)) return { ok: true, reason: 'Title found in the PDF', pdfTitle };
  if (!info.text || info.text.trim().length < 50) return { ok: false, reason: 'No readable text in this PDF (scanned?), so it could not be checked.', pdfTitle };
  const otherDoi = info.dois.find(d => d !== doi);
  if (otherDoi && doi) return { ok: false, reason: `The PDF shows DOI ${otherDoi}; this paper has ${doi}.`, pdfTitle };
  return { ok: false, reason: 'The paper’s title was not found on the first pages of the PDF.', pdfTitle };
}
