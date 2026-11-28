// RIS: "TY  - JOUR" … "ER  - " records; repeated tags (AU, KW) become lists.
export type RisRecord = Record<string, string[]>;

export function parseRis(text: string): RisRecord[] {
  const out: RisRecord[] = [];
  let cur: RisRecord | null = null;
  let last = '';
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9]) {2}-\s?(.*)$/.exec(raw);
    if (!m) {
      if (cur && last && raw.trim()) cur[last]![cur[last]!.length - 1] += ' ' + raw.trim();
      continue;
    }
    const [, tag, val] = m as unknown as [string, string, string];
    if (tag === 'TY') {
      cur = { TY: [val.trim()] };
      last = 'TY';
      continue;
    }
    if (!cur) continue;
    if (tag === 'ER') {
      out.push(cur);
      cur = null;
      continue;
    }
    (cur[tag] ??= []).push(val.trim());
    last = tag;
  }
  if (cur) out.push(cur);
  return out;
}

export function writeRis(records: RisRecord[]): string {
  return records.map(r => [`TY  - ${r.TY?.[0] ?? 'GEN'}`, ...Object.entries(r).filter(([k]) => k !== 'TY').flatMap(([k, vs]) => vs.filter(Boolean).map(v => `${k}  - ${v.replace(/\r?\n/g, ' ')}`)), 'ER  - '].join('\n')).join('\n\n') + '\n';
}
