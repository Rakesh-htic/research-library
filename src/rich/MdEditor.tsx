import { useEffect, useRef } from 'react';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { FORMAT_KEYS } from './format';
import { slashMenu } from './slash';
import { selectionBubble } from './bubble';

// token colours from design tokens
const mdHighlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '650', color: 'var(--fg)' },
  { tag: tags.strong, fontWeight: '650' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: 'var(--accent)' },
  { tag: tags.url, color: 'var(--fg-subtle)' },
  { tag: tags.monospace, color: 'var(--c-purple)' },
  { tag: tags.quote, color: 'var(--fg-muted)' },
  { tag: [tags.processingInstruction, tags.list, tags.contentSeparator], color: 'var(--fg-subtle)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--text-md)', background: 'var(--surface)', color: 'var(--fg)' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6', overflow: 'auto', fontVariantLigatures: 'none' },
  '.cm-content': { padding: 'var(--space-3)', caretColor: 'var(--fg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { background: 'var(--accent-soft) !important' },
  '.cm-cursor': { borderLeftColor: 'var(--fg)' },
  '.cm-placeholder': { color: 'var(--fg-subtle)' },
  // "/" menu
  '.cm-tooltip.cm-slash': { background: 'var(--surface)', border: 'var(--border-width) solid var(--border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md)', padding: '4px', fontFamily: 'var(--font-ui)' },
  '.cm-tooltip.cm-slash > ul': { maxHeight: '18em', minWidth: '15em', fontFamily: 'var(--font-ui)' },
  '.cm-tooltip.cm-slash > ul > li': { display: 'flex', alignItems: 'baseline', gap: '1em', padding: '5px 8px', borderRadius: 'var(--radius-sm)', color: 'var(--fg)', fontSize: 'var(--text-sm)' },
  '.cm-tooltip.cm-slash > ul > li[aria-selected]': { background: 'var(--accent-soft)', color: 'var(--fg)' },
  '.cm-tooltip.cm-slash .cm-completionDetail': { marginLeft: 'auto', fontStyle: 'normal', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--fg-subtle)' },
  '.cm-tooltip.cm-slash .cm-completionMatchedText': { textDecoration: 'none', fontWeight: 'var(--weight-medium)' },
  // selection bubble
  '&:not(.cm-focused) .cm-tooltip.cm-bubble': { display: 'none' },
  '.cm-tooltip.cm-bubble': { background: 'var(--surface)', border: 'var(--border-width) solid var(--border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md)', padding: '3px', fontFamily: 'var(--font-ui)', margin: '-6px 0' },
  '.cm-bubble-row': { display: 'flex', alignItems: 'center', gap: '1px' },
  '.cm-bubble-sw': { gap: '6px', padding: '4px 4px 2px', borderTop: 'var(--border-width) solid var(--border)', marginTop: '3px' },
  '.cm-bubble-b': { minWidth: '28px', height: '28px', padding: '0 6px', border: '0', borderRadius: 'var(--radius-sm)', background: 'none', color: 'var(--fg)', cursor: 'pointer', fontSize: 'var(--text-sm)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  '.cm-bubble-b:hover, .cm-bubble-b[aria-expanded=true]': { background: 'var(--surface-2)' },
  '.cm-bubble-b.cm-bubble-dot': { minWidth: '20px', width: '20px', height: '20px', padding: '0', borderRadius: 'var(--radius-pill)', border: 'var(--border-width) solid var(--border-strong)' },
  '.cm-bubble-sep': { width: '1px', height: '18px', background: 'var(--border)', margin: '0 3px' },
  '.cm-bubble-a': { color: 'var(--c-red)', fontWeight: 'var(--weight-bold)' },
  '.cm-bubble-hl': { background: 'var(--h-yellow)', padding: '0 2px', borderRadius: '2px' },
  '.cm-bubble-tex': { fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' },
});

/** Markdown source editor (CodeMirror 6), with a "/" menu and a selection bubble. Re-created when `docKey` changes (another paper / field). */
export function MdEditor(props: { docKey: string; value: string; onChange: (v: string) => void; onView?: (v: EditorView | null) => void; placeholder?: string; label: string; autoFocus?: boolean; /** "/" menu + selection bubble (2.11); default on */ helpers?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const onChange = useRef(props.onChange);
  onChange.current = props.onChange;
  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: props.value,
        extensions: [
          Prec.high(keymap.of(FORMAT_KEYS)),
          history(),
          drawSelection(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown(),
          ...(props.helpers === false ? [] : [slashMenu(), selectionBubble()]),
          syntaxHighlighting(mdHighlight),
          EditorView.lineWrapping,
          cmPlaceholder(props.placeholder ?? 'Write here… type / for headings, lists, equations'),
          EditorView.contentAttributes.of({ 'aria-label': props.label, 'aria-multiline': 'true' }),
          theme,
          EditorView.updateListener.of(u => {
            if (u.docChanged) onChange.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    props.onView?.(view);
    if (props.autoFocus) view.focus();
    return () => {
      props.onView?.(null);
      view.destroy();
    };
    // the editor is rebuilt only for a new document
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey]);
  return <div ref={host} className="cm-host" />;
}
