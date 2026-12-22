// Note sections (2.0): a paper's notes stay ONE Markdown text; sections are its "## Heading" parts.
// The template (settings/db.noteTemplate) only says which sections to offer and in what order.
// Text before the first heading and headings not in the template are always kept as they are.
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { setSettingOps } from '../list/ops';

export const DEFAULT_TEMPLATE = ['Summary', 'Problem', 'Method', 'Results', 'Limitations', 'My ideas', 'Quotes'];

export function noteTemplate(c: Collections): string[] {
  const t = (c.settings?.db as Record<string, unknown> | undefined)?.noteTemplate;
  return Array.isArray(t) && t.length ? (t as string[]).map(String).filter(Boolean) : DEFAULT_TEMPLATE;
}
export const setTemplateOps = (c: Collections, names: string[]): Op[] => setSettingOps(c, { noteTemplate: names.map(n => n.trim()).filter(Boolean) });

type Block = { heading: string | null; body: string };
const H = /^##[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Split into blocks at "## " headings (fenced code is not split). */
export function blocks(text: string): Block[] {
  const out: Block[] = [{ heading: null, body: '' }];
  const lines: string[] = [];
  let fence = false;
  const push = () => {
    out[out.length - 1]!.body = lines.join('\n');
    lines.length = 0;
  };
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && H.exec(line);
    if (m) {
      push();
      out.push({ heading: m[1]!, body: '' });
    } else lines.push(line);
  }
  push();
  return out;
}
const join = (bs: Block[]) =>
  bs
    .map(b => (b.heading === null ? b.body.replace(/\s+$/, '') : `## ${b.heading}\n${b.body.replace(/^\n+/, '').replace(/\s+$/, '')}`))
    .filter((s, i) => i > 0 || s !== '')
    .join('\n\n')
    .replace(/\s+$/, '');

/** Body of a section ('' if missing). `null` = the text before the first heading ("General"). */
export function getSection(text: string, name: string | null): string {
  const b = blocks(text).find(x => (name === null ? x.heading === null : x.heading !== null && same(x.heading, name)));
  return (b?.body ?? '').replace(/^\n+/, '').replace(/\s+$/, '');
}

/** Replace (or add, in template order) one section. An emptied section disappears. */
export function setSection(text: string, name: string | null, body: string, template: string[] = DEFAULT_TEMPLATE): string {
  const bs = blocks(text);
  const clean = body.replace(/\s+$/, '');
  const i = bs.findIndex(x => (name === null ? x.heading === null : x.heading !== null && same(x.heading, name)));
  if (i >= 0) {
    if (!clean.trim() && name !== null) bs.splice(i, 1);
    else bs[i] = { ...bs[i]!, body: clean };
    return join(bs);
  }
  if (!clean.trim()) return text;
  // new section: after the last existing section that comes earlier in the template, else after the general text
  const pos = template.findIndex(t => same(t, name!));
  let at = 1;
  bs.forEach((b, k) => {
    if (b.heading === null) return;
    const p = template.findIndex(t => same(t, b.heading!));
    if (p >= 0 && p < pos) at = k + 1;
  });
  bs.splice(at, 0, { heading: name!, body: clean });
  return join(bs);
}

/** Which sections have text (for dots on the tabs). */
export function filledSections(text: string): Set<string> {
  return new Set(blocks(text).filter(b => b.heading !== null && b.body.trim()).map(b => b.heading!.trim().toLowerCase()));
}

/** A highlight into the notes: "> quote (p. N)" added to the Quotes section (or the general text). */
export function quoteIntoNote(text: string, quote: string, page: number, template: string[]): string {
  const sec = template.find(t => same(t, 'Quotes')) ?? null;
  const line = `> ${quote.replace(/\s+/g, ' ').trim()} (p. ${page})`;
  const cur = getSection(text, sec);
  if (cur.includes(line)) return text;
  return setSection(text, sec, cur ? `${cur}\n\n${line}` : line, template);
}
