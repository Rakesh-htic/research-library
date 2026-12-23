// "/" menu for the Markdown editor (2.11): type / at the start of a word to insert a block or a format.
// Every item writes the same text syntax as the toolbar, so notes stay 100 % compatible.
import { autocompletion, closeCompletion, completionStatus, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export type SlashItem = {
  id: string;
  label: string;
  /** the syntax it writes, shown in the menu */
  hint: string;
  /** extra words that find it */
  words: string;
  /** a line prefix ("## ") … */
  prefix?: string;
  /** … or text to insert; `sel` = [start, length] of what is selected afterwards (inside `text`) */
  text?: string | (() => string);
  sel?: [number, number];
  /** a block that needs its own paragraph (blank line before) */
  block?: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

export const SLASH_ITEMS: SlashItem[] = [
  { id: 'h1', label: 'Heading 1', hint: '#', words: 'title h1', prefix: '# ' },
  { id: 'h2', label: 'Heading 2', hint: '##', words: 'h2 section', prefix: '## ' },
  { id: 'h3', label: 'Heading 3', hint: '###', words: 'h3 subsection', prefix: '### ' },
  { id: 'ul', label: 'Bullet list', hint: '-', words: 'ul unordered points', prefix: '- ' },
  { id: 'ol', label: 'Numbered list', hint: '1.', words: 'ol ordered', prefix: '1. ' },
  { id: 'todo', label: 'To-do', hint: '- [ ]', words: 'task checkbox check', prefix: '- [ ] ' },
  { id: 'quote', label: 'Quote', hint: '>', words: 'blockquote cite', prefix: '> ' },
  { id: 'eq', label: 'Equation', hint: '$$ … $$', words: 'math latex display formula maths', text: '$$\n\n$$', sel: [3, 0], block: true },
  { id: 'im', label: 'Inline math', hint: '$x$', words: 'latex formula maths', text: '$x$', sel: [1, 1] },
  { id: 'code', label: 'Code block', hint: '```', words: 'pre program', text: '```\n\n```', sel: [4, 0], block: true },
  { id: 'table', label: 'Table', hint: '| a | b |', words: 'grid columns', text: '| Column | Column |\n| --- | --- |\n|  |  |\n', sel: [2, 6], block: true },
  { id: 'hr', label: 'Divider', hint: '---', words: 'rule line separator hr', text: '---\n', block: true },
  { id: 'link', label: 'Link', hint: '[text](url)', words: 'url web href', text: '[text](https://)', sel: [7, 8] },
  { id: 'hl', label: 'Highlight', hint: '==text==', words: 'mark yellow marker', text: '==text==', sel: [2, 4] },
  { id: 'red', label: 'Red text', hint: '{red|…}', words: 'colour color', text: '{red|text}', sel: [5, 4] },
  { id: 'blue', label: 'Blue text', hint: '{blue|…}', words: 'colour color', text: '{blue|text}', sel: [6, 4] },
  { id: 'green', label: 'Green text', hint: '{green|…}', words: 'colour color', text: '{green|text}', sel: [7, 4] },
  { id: 'date', label: "Today's date", hint: today(), words: 'now day time', text: today },
];

/** The items matching what was typed after "/": label words first, then extra words. */
export function slashMatches(q: string): SlashItem[] {
  const s = q.trim().toLowerCase();
  if (!s) return SLASH_ITEMS;
  const starts = (t: string) => t.toLowerCase().split(/[\s-]+/).some(w => w.startsWith(s));
  return [...SLASH_ITEMS.filter(i => starts(i.label) || i.label.toLowerCase().startsWith(s)), ...SLASH_ITEMS.filter(i => !(starts(i.label) || i.label.toLowerCase().startsWith(s)) && (starts(i.words) || i.id === s))];
}

/** The edit that replaces "/query" (from…to) with the item. Pure: works on a state. */
export function slashChange(state: EditorState, from: number, to: number, item: SlashItem): TransactionSpec {
  const line = state.doc.lineAt(from);
  const before = state.sliceDoc(line.from, from);
  const atStart = !before.trim();
  if (item.prefix) {
    // at the start of a line: the line becomes that block; mid-line: a new line
    const insert = atStart ? item.prefix : '\n' + item.prefix;
    const at = atStart ? line.from : from;
    return { changes: { from: at, to, insert }, selection: { anchor: at + insert.length }, userEvent: 'input.complete', scrollIntoView: true };
  }
  const text = typeof item.text === 'function' ? item.text() : (item.text ?? '');
  // a block gets its own paragraph: a blank line before it when the line above has text
  const blockAtStart = !!item.block && atStart;
  const prev = line.number > 1 ? state.doc.line(line.number - 1).text : '';
  const lead = !item.block ? '' : atStart ? (prev.trim() ? '\n' : '') : '\n\n';
  const changeFrom = blockAtStart ? line.from : from;
  const start = changeFrom + lead.length;
  const insert = lead + text;
  const sel = item.sel ? EditorSelection.single(start + item.sel[0], start + item.sel[0] + item.sel[1]) : EditorSelection.cursor(start + text.length);
  return { changes: { from: changeFrom, to, insert }, selection: sel, userEvent: 'input.complete', scrollIntoView: true };
}

function source(ctx: CompletionContext): CompletionResult | null {
  const m = ctx.matchBefore(/\/[a-z0-9-]*$/i);
  if (!m) return null;
  const ch = m.from > 0 ? ctx.state.sliceDoc(m.from - 1, m.from) : '';
  if (ch && !/\s/.test(ch)) return null; // "and/or", "http://"
  const items = slashMatches(m.text.slice(1));
  if (!items.length) return null;
  const options: Completion[] = items.map((it, i) => ({
    label: it.label,
    detail: it.hint,
    boost: 99 - i, // keep our order
    apply: (view: EditorView, _c: Completion, from: number, to: number) => view.dispatch(slashChange(view.state, from, to, it)),
  }));
  // filtered here, synchronously on every keystroke, so a fast "/eq⏎" picks Equation
  return { from: m.from, options, filter: false, update: (_r, _f, _t, c) => source(c) };
}

/** The "/" menu extension. */
export const slashMenu = () =>
  autocompletion({
    override: [source],
    icons: false,
    activateOnTyping: true,
    activateOnTypingDelay: 0, // open at once, so a quick "/eq⏎" works
    closeOnBlur: true,
    tooltipClass: () => 'cm-slash',
    optionClass: () => 'cm-slash-opt',
  });

/** Close the "/" menu if it is open (for dialogs that would otherwise close on Esc). */
export function closeSlash(view: EditorView | null): boolean {
  if (!view || !completionStatus(view.state)) return false;
  return closeCompletion(view);
}
