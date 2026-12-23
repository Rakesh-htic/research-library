// Selection bubble for the Markdown editor (2.11): select text → a small bar to format it.
// Writes the same syntax as the toolbar and shortcuts (format.ts). Shown only while the editor has focus.
import { StateField, type EditorState } from '@codemirror/state';
import { showTooltip, type EditorView, type Tooltip } from '@codemirror/view';
import { HL_COLORS, TXT_COLORS } from './markdown';
import * as F from './format';

type Btn = { label: string; html: string; run: (v: EditorView) => unknown; cls?: string };

// Lucide (ISC) paths, drawn like the app's other icons
const svg = (d: string) => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const LINK = svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>');
const CODE = svg('<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>');

const MAIN: Btn[] = [
  { label: 'Bold', html: '<b>B</b>', run: F.bold },
  { label: 'Italic', html: '<i>I</i>', run: F.italic },
  { label: 'Underline', html: '<u>U</u>', run: F.underline },
  { label: 'Strikethrough', html: '<s>S</s>', run: F.strike },
];
const AFTER: Btn[] = [
  { label: 'Link', html: LINK, run: F.link },
  { label: 'Inline math', html: '<span class="cm-bubble-tex">$x$</span>', run: F.inlineMath },
  { label: 'Inline code', html: CODE, run: F.code },
];

function button(b: Btn, view: EditorView): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'cm-bubble-b' + (b.cls ? ' ' + b.cls : '');
  el.setAttribute('aria-label', b.label);
  el.title = b.label;
  el.innerHTML = b.html;
  // keep the editor's focus and selection
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', () => b.run(view));
  return el;
}

function createBubble(view: EditorView) {
  const dom = document.createElement('div');
  dom.className = 'cm-bubble';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', 'Format selection');
  const row = document.createElement('div');
  row.className = 'cm-bubble-row';
  const swatches = document.createElement('div');
  swatches.className = 'cm-bubble-row cm-bubble-sw';
  swatches.hidden = true;
  const showSwatches = (kind: 'c' | 'h', trigger: HTMLButtonElement) => {
    const open = swatches.dataset.kind === kind && !swatches.hidden;
    for (const t of row.querySelectorAll('[aria-expanded]')) t.setAttribute('aria-expanded', 'false');
    swatches.hidden = open;
    swatches.dataset.kind = kind;
    trigger.setAttribute('aria-expanded', String(!open));
    swatches.replaceChildren(
      ...(kind === 'c' ? TXT_COLORS : HL_COLORS).map(col =>
        button({ label: `${kind === 'c' ? 'Colour' : 'Highlight'} ${col}`, html: '', cls: 'cm-bubble-dot', run: v => (kind === 'c' ? F.colour(v, col) : F.hl(v, col)) }, view),
      ),
    );
    swatches.querySelectorAll<HTMLElement>('.cm-bubble-dot').forEach((d, i) => (d.style.background = `var(--${kind === 'c' ? 'c' : 'h'}-${(kind === 'c' ? TXT_COLORS : HL_COLORS)[i]})`));
  };
  const sep = () => Object.assign(document.createElement('span'), { className: 'cm-bubble-sep' });
  const colourBtn = button({ label: 'Colour', html: '<span class="cm-bubble-a">A</span>', run: () => showSwatches('c', colourBtn) }, view);
  const hlBtn = button({ label: 'Highlighter', html: '<span class="cm-bubble-hl">ab</span>', run: () => showSwatches('h', hlBtn) }, view);
  colourBtn.setAttribute('aria-expanded', 'false');
  hlBtn.setAttribute('aria-expanded', 'false');
  row.append(...MAIN.map(b => button(b, view)), sep(), colourBtn, hlBtn, sep(), ...AFTER.map(b => button(b, view)));
  dom.append(row, swatches);
  return { dom };
}

// below the selection on touch screens, where the system menu sits above it
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function bubbleFor(state: EditorState, prev: readonly Tooltip[]): readonly Tooltip[] {
  const r = state.selection.main;
  if (r.empty || !state.sliceDoc(r.from, r.to).trim()) return [];
  if (prev[0]?.pos === r.from) return prev; // same place: keep it (and an open colour row)
  return [{ pos: r.from, above: !coarse(), strictSide: false, arrow: false, create: createBubble }];
}

/** The selection bubble extension. */
export const selectionBubble = () =>
  StateField.define<readonly Tooltip[]>({
    create: s => bubbleFor(s, []),
    update: (t, tr) => (tr.docChanged || tr.selection ? bubbleFor(tr.state, t) : t),
    provide: f => showTooltip.computeN([f], s => s.field(f)),
  });
