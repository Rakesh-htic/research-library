// PDF file names from a pattern (desktop files.js baseName): {year}, {title}, {venue}, {id}.
// Default {year}_{title}; filesystem-safe; unique inside pdfs/.
export const DEFAULT_PATTERN = '{year}_{title}';

export function cleanName(t: unknown): string {
  return String(t ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9\- ]+/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
}

export function baseName(p: { date: string; title: string; venue: string; ref: string }, pattern = DEFAULT_PATTERN): string {
  const year = (String(p.date || '').match(/^\d{4}/) || ['nd'])[0];
  let title = cleanName(p.title) || 'Untitled';
  if (title.length > 140) title = title.slice(0, 140).replace(/_[^_]*$/, '');
  return (
    String(pattern || DEFAULT_PATTERN)
      .replace('{year}', year)
      .replace('{title}', title)
      .replace('{venue}', cleanName(p.venue).slice(0, 40))
      .replace('{id}', cleanName(p.ref).slice(0, 60)) || 'paper'
  );
}

/** 'pdfs/<base>.pdf', or '<base>_2.pdf' … when the name is taken by another paper's file. */
export function uniquePath(base: string, taken: Set<string>): string {
  for (let n = 1; n < 1000; n++) {
    const path = 'pdfs/' + base + (n > 1 ? '_' + n : '') + '.pdf';
    if (!taken.has(path)) return path;
  }
  throw new Error('Too many files named ' + base);
}
