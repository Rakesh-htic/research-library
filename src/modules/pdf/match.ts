// Which paper is this PDF? (port of the desktop pdf module)
//   1. local: DOI, then arXiv id, then title similarity ≥ 0.9 or the title's words found in page-1 text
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
    const s = Math.max(info.title ? sim(t, info.title) : 0, t.length > 25 ? inText(t, head) : 0);
    if (s > bs) {
      bs = s;
      best = pid;
    }
  }
  return bs >= 0.9 ? best : null;
}

/** Does an online candidate belong to this PDF? */
export function fits(cand: Candidate, info: PdfInfo): boolean {
  return info.text && info.text.length > 200 ? inText(cand.title, info.text.slice(0, 6000)) >= 0.75 : !!info.title && sim(cand.title, info.title) >= 0.8;
}

/** Paper id that already has this exact file (same SHA-256). */
export function byHash(c: Collections, hash: string): string | null {
  for (const [pid, d] of Object.entries(c.files ?? {})) if (d && d.sha256 === hash) return pid;
  return null;
}

/** Queries for an online lookup, most specific first. */
export const lookupQueries = (info: PdfInfo) => [...info.dois.slice(0, 4), info.arxiv ? 'arXiv:' + info.arxiv : '', info.title].filter(Boolean);
