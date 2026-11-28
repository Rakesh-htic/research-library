// RFC 4180 CSV / TSV: quotes, doubled quotes, separators and new lines inside quotes.
export function parseDelimited(text: string, sep?: string): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const d = sep ?? (s.split('\n', 1)[0]!.includes('\t') ? '\t' : ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === d) {
      row.push(cell);
      cell = '';
    }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x !== '')) rows.push(row);
  return rows;
}

export function toDelimited(rows: string[][], sep = ','): string {
  const cell = (v: string) => (/[",\n\r\t]/.test(v) || (sep === ',' && v.includes(',')) ? '"' + v.replace(/"/g, '""') + '"' : v);
  return rows.map(r => r.map(cell).join(sep)).join('\n') + '\n';
}
