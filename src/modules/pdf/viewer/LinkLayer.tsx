// Clickable links of a page: web links open in a new tab; links inside the paper (citations, figures,
// sections) jump to their page.
import { useEffect, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type Link = { box: [number, number, number, number]; url?: string; dest?: unknown };

export function LinkLayer({ doc, n, onDest }: { doc: PDFDocumentProxy; n: number; onDest: (dest: unknown) => void }) {
  const [links, setLinks] = useState<Link[]>([]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const page: PDFPageProxy = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const anns = (await page.getAnnotations()) as { subtype?: string; rect?: number[]; url?: string; unsafeUrl?: string; dest?: unknown }[];
      const out: Link[] = [];
      for (const a of anns) {
        if (a.subtype !== 'Link' || !a.rect) continue;
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect as [number, number, number, number]);
        const box: Link['box'] = [Math.min(x1!, x2!) / vp.width, Math.min(y1!, y2!) / vp.height, Math.abs(x2! - x1!) / vp.width, Math.abs(y2! - y1!) / vp.height];
        const url = a.url ?? a.unsafeUrl;
        if (url && /^(https?:|mailto:)/i.test(url)) out.push({ box, url });
        else if (a.dest) out.push({ box, dest: a.dest });
      }
      if (alive) setLinks(out);
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [doc, n]);
  if (!links.length) return null;
  return (
    <div className="linklayer">
      {links.map((l, i) => {
        const style = { left: `${l.box[0] * 100}%`, top: `${l.box[1] * 100}%`, width: `${l.box[2] * 100}%`, height: `${l.box[3] * 100}%` };
        return l.url ? (
          <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" style={style} title={l.url} aria-label={`Link: ${l.url}`} />
        ) : (
          <button key={i} type="button" style={style} title="Go to this place in the paper" aria-label="Go to this place in the paper" onClick={() => onDest(l.dest)} />
        );
      })}
    </div>
  );
}

/** Page number (1-based) of an internal destination, or 0. */
export async function destPage(doc: PDFDocumentProxy, dest: unknown): Promise<number> {
  try {
    const d = typeof dest === 'string' ? await doc.getDestination(dest) : (dest as unknown[] | null);
    const ref = d?.[0];
    if (ref == null) return 0;
    const idx = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
    return idx + 1;
  } catch {
    return 0;
  }
}
