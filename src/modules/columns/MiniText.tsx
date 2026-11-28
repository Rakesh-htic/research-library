import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RichText } from '../../rich/RichText';
import { HL_COLORS, TXT_COLORS } from '../../rich/markdown';
import { taLink, taPrefix, taShortcut, taWrap, type TaState } from '../../rich/taFormat';
import { Popover } from '../../ui/ui';

/** Template text label: textarea + mini formatting bar + live preview + "Big editor ⤢". */
export function MiniText(props: { value: string; label: string; onCommit: (v: string) => void; onBig: () => void }) {
  const [v, setV] = useState(props.value);
  const [prev, setPrev] = useState(props.value);
  const ta = useRef<HTMLTextAreaElement>(null);
  const timer = useRef(0);
  const dirty = useRef(false);
  const sel = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (!dirty.current) setV(props.value);
  }, [props.value]);
  useEffect(() => {
    const t = window.setTimeout(() => setPrev(v), 250);
    return () => window.clearTimeout(t);
  }, [v]);
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
    if (sel.current) {
      el.setSelectionRange(sel.current[0], sel.current[1]);
      sel.current = null;
    }
  }, [v]);
  const commit = (x: string) => {
    window.clearTimeout(timer.current);
    dirty.current = false;
    if (x !== props.value) props.onCommit(x);
  };
  const change = (x: string) => {
    setV(x);
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(x), 600);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const state = (): TaState => ({ value: v, start: ta.current?.selectionStart ?? v.length, end: ta.current?.selectionEnd ?? v.length });
  const apply = (s: TaState) => {
    sel.current = [s.start, s.end];
    change(s.value);
    ta.current?.focus();
  };
  const T = (label: string, f: (s: TaState) => TaState, body: ReactNode) => (
    <button type="button" className="tool mt" aria-label={label} title={label} onMouseDown={e => e.preventDefault()} onClick={() => apply(f(state()))}>
      {body}
    </button>
  );
  return (
    <div className="minitext">
      <div className="mtools" role="toolbar" aria-label={`Formatting for ${props.label}`}>
        {T('Bold', s => taWrap(s, '**', '**'), <b>B</b>)}
        {T('Italic', s => taWrap(s, '*', '*'), <i>I</i>)}
        {T('Underline', s => taWrap(s, '++', '++'), <u>U</u>)}
        {T('Strike', s => taWrap(s, '~~', '~~'), <s>S</s>)}
        <Popover label="Colour" trigger={<button type="button" className="tool mt" aria-label="Text colour" onMouseDown={e => e.preventDefault()}><span className="tool-a">A</span></button>}>
          <div className="swatch-row">
            {TXT_COLORS.map(c => (
              <button key={c} type="button" className="sw" aria-label={`Text colour ${c}`} style={{ background: `var(--c-${c})` }} onMouseDown={e => e.preventDefault()} onClick={() => apply(taWrap(state(), `{${c}|`, '}'))} />
            ))}
          </div>
        </Popover>
        <Popover label="Highlight" trigger={<button type="button" className="tool mt" aria-label="Highlight" onMouseDown={e => e.preventDefault()}><span className="tool-hl">ab</span></button>}>
          <div className="swatch-row">
            {HL_COLORS.map(c => (
              <button key={c} type="button" className="sw" aria-label={`Highlight ${c}`} style={{ background: `var(--h-${c})` }} onMouseDown={e => e.preventDefault()} onClick={() => apply(c === 'yellow' ? taWrap(state(), '==', '==') : taWrap(state(), `{hl-${c}|`, '}'))} />
            ))}
          </div>
        </Popover>
        {T('Inline math', s => taWrap(s, '$', '$', 'x'), '$x$')}
        {T('Display math', s => taWrap(s, '$$\n', '\n$$', 'Eq'), '$$')}
        {T('Bullet', s => taPrefix(s, '- '), '•')}
        {T('Code', s => taWrap(s, '`', '`', 'code'), '</>')}
        {T('Link', taLink, '🔗')}
        <button type="button" className="tool mt" aria-label="Big editor" title="Big editor" onClick={() => (commit(v), props.onBig())}>
          ⤢
        </button>
      </div>
      <textarea
        ref={ta}
        className="input tv"
        rows={2}
        aria-label={props.label}
        value={v}
        onChange={e => change(e.target.value)}
        onBlur={() => dirty.current && commit(v)}
        onKeyDown={e => {
          const r = taShortcut(e, state());
          if (r) {
            e.preventDefault();
            apply(r);
          }
        }}
      />
      {prev.trim() && (
        <div className="tv-prev">
          <RichText text={prev} />
        </div>
      )}
    </div>
  );
}
