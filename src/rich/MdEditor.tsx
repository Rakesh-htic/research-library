import { useEffect, useRef } from 'react';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { FORMAT_KEYS } from './format';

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
});

/** Markdown source editor (CodeMirror 6). Re-created when `docKey` changes (another paper / field). */
export function MdEditor(props: { docKey: string; value: string; onChange: (v: string) => void; onView?: (v: EditorView | null) => void; placeholder?: string; label: string; autoFocus?: boolean }) {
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
          syntaxHighlighting(mdHighlight),
          EditorView.lineWrapping,
          cmPlaceholder(props.placeholder ?? 'Write here… Markdown, $LaTeX$, {red|colour}, ==highlight=='),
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
