// Builds small, valid, SYNTHETIC PDFs for tests (no real papers in this public repo).
export type Line = { text: string; size?: number; y?: number };

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export function makePdf(pages: Line[][], meta: { title?: string } = {}): Uint8Array {
  const objs: string[] = [];
  const nPages = pages.length;
  // 1 catalog, 2 pages, 3 font, 4 info, then per page: page obj + content obj
  const pageIds = pages.map((_, i) => 5 + i * 2);
  objs[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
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
    objs[pageIds[i]!] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i]! + 1} 0 R >>`;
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
export function paperPdf(o: { title: string; doi?: string; arxiv?: string; body?: string; metaTitle?: string; extraPages?: number }): Uint8Array {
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
  return makePdf(pages, o.metaTitle ? { title: o.metaTitle } : {});
}
