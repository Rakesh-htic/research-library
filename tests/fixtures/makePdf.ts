// Builds small, valid, SYNTHETIC PDFs for tests (no real papers in this public repo).
export type Line = { text: string; size?: number; y?: number };

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Extras for reader tests: link annotations (web or to a page) and an outline. */
export type PdfExtras = { links?: { page: number; rect: [number, number, number, number]; url?: string; toPage?: number }[]; outline?: { title: string; page: number }[] };

export function makePdf(pages: Line[][], meta: { title?: string } = {}, extras: PdfExtras = {}): Uint8Array {
  const objs: string[] = [];
  const nPages = pages.length;
  // 1 catalog, 2 pages, 3 font, 4 info, then per page: page obj + content obj
  const pageIds = pages.map((_, i) => 5 + i * 2);
  let next = 5 + nPages * 2;
  const dest = (pg: number) => `[${pageIds[pg - 1]} 0 R /XYZ 0 792 0]`;
  const annots: Record<number, number[]> = {};
  for (const l of extras.links ?? []) {
    const id = next++;
    const action = l.url ? `/A << /S /URI /URI (${esc(l.url)}) >>` : `/Dest ${dest(l.toPage ?? 1)}`;
    objs[id] = `<< /Type /Annot /Subtype /Link /Rect [${l.rect.join(' ')}] /Border [0 0 0] ${action} >>`;
    (annots[l.page] ??= []).push(id);
  }
  let outlines = '';
  if (extras.outline?.length) {
    const root = next++;
    const ids = extras.outline.map(() => next++);
    extras.outline.forEach((o, i) => {
      objs[ids[i]!] = `<< /Title (${esc(o.title)}) /Parent ${root} 0 R ${i ? `/Prev ${ids[i - 1]} 0 R` : ''} ${i < ids.length - 1 ? `/Next ${ids[i + 1]} 0 R` : ''} /Dest ${dest(o.page)} >>`;
    });
    objs[root] = `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids.at(-1)} 0 R /Count ${ids.length} >>`;
    outlines = ` /Outlines ${root} 0 R`;
  }
  objs[1] = `<< /Type /Catalog /Pages 2 0 R${outlines} >>`;
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${nPages} >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  objs[4] = `<< /Producer (rl-test) ${meta.title ? `/Title (${esc(meta.title)})` : ''} >>`;
  pages.forEach((lines, i) => {
    let y = 740;
    const body = lines
      .map(l => {
        const size = l.size ?? 11;
        const yy = l.y ?? y;
        y = yy - size * 1.6;
        return `BT /F1 ${size} Tf 60 ${yy} Td (${esc(l.text)}) Tj ET`;
      })
      .join('\n');
    const an = annots[i + 1]?.length ? ` /Annots [${annots[i + 1]!.map(id => `${id} 0 R`).join(' ')}]` : '';
    objs[pageIds[i]!] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i]! + 1} 0 R${an} >>`;
    objs[pageIds[i]! + 1] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offs[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += String(offs[id]).padStart(10, '0') + ' 00000 n \n';
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** A typical first page: venue line, big title, authors, DOI, body text. */
export function paperPdf(o: { title: string; doi?: string; arxiv?: string; body?: string; metaTitle?: string; extraPages?: number; extras?: PdfExtras }): Uint8Array {
  const p1: Line[] = [
    { text: 'Sample Robotics Letters, vol. 1', size: 9 },
    { text: o.title, size: 20 },
    { text: 'A. Author and B. Writer', size: 11 },
  ];
  if (o.doi) p1.push({ text: 'DOI: ' + o.doi, size: 9 });
  if (o.arxiv) p1.push({ text: 'arXiv:' + o.arxiv + 'v1 [cs.RO]', size: 9 });
  p1.push({ text: o.body ?? 'Abstract. We study ' + o.title.toLowerCase() + ' with stability guarantees and experiments.', size: 10 });
  const pages = [p1];
  for (let i = 0; i < (o.extraPages ?? 0); i++) pages.push([{ text: `Page ${i + 2}: more text about passivity and energy tanks.`, size: 11 }]);
  return makePdf(pages, o.metaTitle ? { title: o.metaTitle } : {}, o.extras);
}
