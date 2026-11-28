// BibTeX: read @type{key, field = {…} | "…" | number, …} and write entries.
export type BibEntry = { type: string; key: string; fields: Record<string, string> };

const ACCENTS: Record<string, Record<string, string>> = {
  '"': { a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü', e: 'ë', i: 'ï' },
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', c: 'ć', n: 'ń', s: 'ś', z: 'ź' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', N: 'Ñ' },
  c: { c: 'ç', C: 'Ç' },
};
/** Common LaTeX accents and braces → plain text (math in $…$ is kept). */
export function delatex(s: string): string {
  return s
    .replace(/\{\\([`'"^~c])\s*\{?(\w)\}?\}/g, (_m, a: string, ch: string) => ACCENTS[a]?.[ch] ?? ch)
    .replace(/\\([`'"^~])\{?(\w)\}?/g, (_m, a: string, ch: string) => ACCENTS[a]?.[ch] ?? ch)
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBibtex(text: string): BibEntry[] {
  const out: BibEntry[] = [];
  let i = 0;
  while ((i = text.indexOf('@', i)) >= 0) {
    const m = /^@(\w+)\s*([{(])/.exec(text.slice(i));
    if (!m) {
      i++;
      continue;
    }
    const type = m[1]!.toLowerCase();
    const close = m[2] === '{' ? '}' : ')';
    let p = i + m[0].length;
    if (type === 'comment' || type === 'preamble' || type === 'string') {
      i = p;
      continue;
    }
    const keyEnd = text.indexOf(',', p);
    if (keyEnd < 0) break;
    const key = text.slice(p, keyEnd).trim();
    p = keyEnd + 1;
    const fields: Record<string, string> = {};
    for (;;) {
      while (p < text.length && /[\s,]/.test(text[p]!)) p++;
      if (p >= text.length || text[p] === close) break;
      const fm = /^([\w:.-]+)\s*=\s*/.exec(text.slice(p));
      if (!fm) break;
      const name = fm[1]!.toLowerCase();
      p += fm[0].length;
      let val = '';
      if (text[p] === '{') {
        let depth = 0;
        const s = p;
        for (; p < text.length; p++) {
          if (text[p] === '{') depth++;
          else if (text[p] === '}' && --depth === 0) break;
        }
        val = text.slice(s + 1, p);
        p++;
      } else if (text[p] === '"') {
        const s = ++p;
        let depth = 0;
        for (; p < text.length; p++) {
          if (text[p] === '{') depth++;
          else if (text[p] === '}') depth--;
          else if (text[p] === '"' && depth === 0) break;
        }
        val = text.slice(s, p);
        p++;
      } else {
        const vm = /^[^,}\s)]+/.exec(text.slice(p));
        val = vm ? vm[0] : '';
        p += val.length;
      }
      fields[name] = val;
    }
    out.push({ type, key, fields });
    i = p + 1;
  }
  return out;
}

const escBib = (s: string) => s.replace(/([&%_#])/g, '\\$1');
export function writeBibtex(entries: BibEntry[]): string {
  return (
    entries
      .map(e => {
        const fs = Object.entries(e.fields)
          .filter(([, v]) => v !== '' && v != null)
          .map(([k, v]) => `  ${k} = {${k === 'url' || k === 'doi' || k === 'rlid' ? v : escBib(v)}}`);
        return `@${e.type}{${e.key},\n${fs.join(',\n')}\n}`;
      })
      .join('\n\n') + '\n'
  );
}
