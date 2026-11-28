// Read a PDF just enough to identify it (port of desktop pdfinfo.js):
// SHA-256, DOIs from pages 1–2, arXiv id, title (PDF metadata or largest-font text on page 1), first-page text.
import type { PdfInfo } from './match';
import { openPdf, type PdfjsLib } from './pdfjs';

const DOI_RE = /\b10\.\d{4,9}\/[^\s"<>()[\]{}]+/g;
const cleanDoi = (d: string) =>
  d
    .replace(/[.,;:'"\]]+$/, '')
    .replace(/\.pdf$/i, '')
    .toLowerCase();

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

type Item = { str: string; transform: number[] };

/** The largest-font text in the upper part of page 1 is usually the title. */
export function bigLines(items: Item[], h: number): string {
  const sz = (i: Item) => Math.abs(i.transform[3] ?? 0) || Math.hypot(i.transform[2] ?? 0, i.transform[3] ?? 0);
  const top = items.filter(i => (i.transform[5] ?? 0) > h * 0.35 && i.str.trim().length > 1);
  const sizes = [...new Set(top.map(i => Math.round(sz(i) * 2) / 2))].sort((a, b) => b - a);
  for (const s of sizes.slice(0, 3)) {
    const pick = top.filter(i => Math.abs(sz(i) - s) < 0.6).sort((a, b) => (b.transform[5] ?? 0) - (a.transform[5] ?? 0) || (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
    const t = pick
      .map(i => i.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length >= 12 && t.split(' ').length >= 3 && !/^(arxiv|preprint|ieee|accepted|journal|proceedings)/i.test(t)) return t.slice(0, 300);
  }
  return '';
}

export async function inspectPdf(file: Blob & { name?: string }, pdfjs?: PdfjsLib): Promise<PdfInfo> {
  const buf = await file.arrayBuffer();
  const out: PdfInfo = { name: file.name ?? 'file.pdf', size: file.size, hash: await sha256(buf), dois: [], arxiv: '', title: '', text: '', pages: 0, error: '' };
  try {
    const doc = await openPdf(buf.slice(0), pdfjs);
    out.pages = doc.numPages;
    const meta = (await doc.getMetadata().catch(() => ({}))) as { info?: { Title?: string } };
    const texts: string[] = [];
    let titleGuess = '';
    for (let p = 1; p <= Math.min(2, doc.numPages); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 });
      const items = (tc.items as Item[]).filter(i => i.str && i.str.trim());
      texts.push(items.map(i => i.str).join(' '));
      if (p === 1) titleGuess = bigLines(items, vp.height);
    }
    out.text = texts.join('\n').replace(/\s+/g, ' ').slice(0, 20000);
    const p1 = texts[0] ?? '';
    out.dois = [...new Set([...(p1.match(DOI_RE) ?? []), ...((texts[1] ?? '').match(DOI_RE) ?? [])].map(cleanDoi))].slice(0, 8);
    const ax = p1.match(/arXiv:\s*(\d{4}\.\d{4,5})/i) || out.text.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
    out.arxiv = ax ? ax[1]! : '';
    const mt = String(meta.info?.Title ?? '').trim();
    const okMeta = mt.split(/\s+/).length >= 4 && !/^(untitled|microsoft word|title|paper|manuscript)\b|\.(docx?|tex|dvi|pdf)$/i.test(mt);
    out.title = okMeta ? mt : titleGuess;
    await doc.destroy();
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
  }
  return out;
}
