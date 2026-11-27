// Formatting commands for the Markdown source (toolbar + shortcuts). Each works on every selection.
import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** Wrap each selection in before/after; an empty selection inserts a placeholder and selects it. */
export function wrap(view: EditorView, before: string, after: string, placeholder = 'text'): boolean {
  const tr = view.state.changeByRange(r => {
    const sel = view.state.sliceDoc(r.from, r.to);
    // toggle off when the selection is already wrapped
    const pre = view.state.sliceDoc(r.from - before.length, r.from);
    const post = view.state.sliceDoc(r.to, r.to + after.length);
    if (sel && pre === before && post === after)
      return {
        changes: [
          { from: r.from - before.length, to: r.from },
          { from: r.to, to: r.to + after.length },
        ],
        range: EditorSelection.range(r.from - before.length, r.to - before.length),
      };
    const text = sel || placeholder;
    return {
      changes: { from: r.from, to: r.to, insert: before + text + after },
      range: EditorSelection.range(r.from + before.length, r.from + before.length + text.length),
    };
  });
  view.dispatch(view.state.update(tr, { scrollIntoView: true, userEvent: 'input.format' }));
  view.focus();
  return true;
}

/** Toggle a line prefix ("## ", "- ", "1. ", "- [ ] ", "> ") on every selected line. */
export function linePrefix(view: EditorView, prefix: string): boolean {
  const { state } = view;
  const lines = new Set<number>();
  for (const r of state.selection.ranges) for (let l = state.doc.lineAt(r.from).number; l <= state.doc.lineAt(r.to).number; l++) lines.add(l);
  const all = [...lines].map(n => state.doc.line(n));
  const has = (t: string) => (prefix === '1. ' ? /^\d+\. /.test(t) : t.startsWith(prefix));
  const remove = all.every(l => has(l.text));
  const changes: ChangeSpec[] = all.map((l, i) => {
    if (remove) return { from: l.from, to: l.from + (prefix === '1. ' ? (l.text.match(/^\d+\. /)?.[0].length ?? 0) : prefix.length) };
    // headings replace an existing heading prefix
    const old = prefix.startsWith('#') ? (l.text.match(/^#+ /)?.[0].length ?? 0) : 0;
    return { from: l.from, to: l.from + old, insert: prefix === '1. ' ? `${i + 1}. ` : prefix };
  });
  view.dispatch({ changes, userEvent: 'input.format', scrollIntoView: true });
  view.focus();
  return true;
}

export function insertText(view: EditorView, text: string, selectFrom?: number, selectLen = 0): boolean {
  const r = view.state.selection.main;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert: text },
    selection: selectFrom === undefined ? { anchor: r.from + text.length } : { anchor: r.from + selectFrom, head: r.from + selectFrom + selectLen },
    userEvent: 'input.format',
    scrollIntoView: true,
  });
  view.focus();
  return true;
}

export function link(view: EditorView): boolean {
  const r = view.state.selection.main;
  const sel = view.state.sliceDoc(r.from, r.to);
  if (/^https?:\/\/\S+$/.test(sel)) return insertText(view, `[text](${sel})`, 1, 4);
  const t = sel || 'text';
  return insertText(view, `[${t}](https://)`, t.length + 3, 8);
}

export function code(view: EditorView): boolean {
  const r = view.state.selection.main;
  const sel = view.state.sliceDoc(r.from, r.to);
  return sel.includes('\n') ? wrap(view, '```\n', '\n```', 'code') : wrap(view, '`', '`', 'code');
}

export function rule(view: EditorView): boolean {
  const r = view.state.selection.main;
  const line = view.state.doc.lineAt(r.from);
  const lead = line.text.trim() ? '\n\n' : '';
  return insertText(view, lead + '---\n');
}

export const inlineMath = (v: EditorView) => wrap(v, '$', '$', 'x');
export const displayMath = (v: EditorView) => wrap(v, '$$\n', '\n$$', 'Eq');
export const bold = (v: EditorView) => wrap(v, '**', '**');
export const italic = (v: EditorView) => wrap(v, '*', '*');
export const underline = (v: EditorView) => wrap(v, '++', '++');
export const strike = (v: EditorView) => wrap(v, '~~', '~~');
export const highlight = (v: EditorView) => wrap(v, '==', '==');
export const colour = (v: EditorView, c: string) => wrap(v, `{${c}|`, '}');
export const hl = (v: EditorView, c: string) => (c === 'yellow' ? highlight(v) : wrap(v, `{hl-${c}|`, '}'));

/** Shortcuts shared by every rich-text box. */
export const FORMAT_KEYS = [
  { key: 'Mod-b', run: bold },
  { key: 'Mod-i', run: italic },
  { key: 'Mod-u', run: underline },
  { key: 'Mod-k', run: link },
  { key: 'Mod-Shift-h', run: highlight },
  { key: 'Mod-m', run: inlineMath },
  { key: 'Mod-Shift-m', run: displayMath },
];
