import * as RDialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { DbSession } from '../../core/sync';
import { colDefs, colVal, isEmptyVal, paperLink, toPaper, valText } from '../../core/model';
import { MdEditor } from '../../rich/MdEditor';
import { RichText } from '../../rich/RichText';
import { HL_COLORS, TXT_COLORS } from '../../rich/markdown';
import * as F from '../../rich/format';
import { Button, Popover, Tip } from '../../ui/ui';
import { useList } from '../list/store';
import { tickOps, untickOps } from '../list/ops';
import { fieldText, fieldValid, setFieldOps, writingFields } from './fields';
import { useEditor } from './store';
import './editor.css';

const SAVE_MS = 500;

/** The notes editor: a large slide-over with Markdown source | live preview. */
export function Editor({ session }: { session: DbSession }) {
  const { pid, field, setField, close, open } = useEditor();
  const shown = useList(s => s.shown);
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const view = useRef<EditorView | null>(null);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState('');
  const pending = useRef<{ pid: string; field: string; text: string } | null>(null);
  const timer = useRef<number>(0);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (!p || ro) return;
    const ops = setFieldOps(session.engine.collections, p.pid, p.field, p.text);
    if (ops.length) session.engine.apply(ops);
  }, [session, ro]);

  // load the field when the paper or field changes (save the previous one first)
  const key = pid ? `${pid}::${field}` : '';
  useEffect(() => {
    if (!pid) return;
    const t = fieldText(session.engine.collections, pid, field);
    setText(t);
    setPreview(t);
    return flush;
  }, [key, pid, field, session, flush]);

  // live preview, lightly debounced
  useEffect(() => {
    const t = window.setTimeout(() => setPreview(text), 150);
    return () => window.clearTimeout(t);
  }, [text]);

  // save when the tab is hidden / closed
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flush]);

  if (!pid) return null;
  const doc = c.papers?.[pid];
  if (!doc) return null;
  if (!fieldValid(c, field)) {
    window.setTimeout(() => setField('n'));
    return null;
  }
  const p = toPaper(pid, doc);
  const fields = writingFields(c);
  const pos = shown.indexOf(pid);
  const go = (d: number) => {
    const next = shown[pos + d];
    if (!next) return;
    flush();
    open(next, field);
  };
  const isOut = !!c.excluded?.[pid];
  const others = colDefs(c).filter(d => d.type !== 'text');
  const run = (fn: (v: EditorView) => unknown) => () => view.current && fn(view.current);

  const onChange = (v: string) => {
    setText(v);
    pending.current = { pid, field, text: v };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_MS);
  };

  return (
    <RDialog.Root
      open
      onOpenChange={o => {
        if (!o) {
          flush();
          close();
        }
      }}
    >
      <RDialog.Portal>
        <RDialog.Overlay className="ed-overlay" />
        <RDialog.Content className="ed" aria-describedby={undefined} onOpenAutoFocus={e => e.preventDefault()}>
          <header className="ed-head">
            <div className="ed-title">
              <RDialog.Title asChild>
                <h2>{p.title}</h2>
              </RDialog.Title>
              <div className="ed-meta">
                {[p.date, p.venue, p.kind].filter(Boolean).join(' · ')}
                {paperLink(p) && (
                  <>
                    {' · '}
                    <a href={paperLink(p)} target="_blank" rel="noopener noreferrer">
                      open online
                    </a>
                  </>
                )}
              </div>
            </div>
            <div className="ed-nav">
              <Button size="sm" variant="ghost" disabled={pos <= 0} onClick={() => go(-1)} aria-label="Previous paper">
                ← Prev
              </Button>
              <span className="ed-pos">{pos >= 0 ? `${pos + 1} / ${shown.length}` : ''}</span>
              <Button size="sm" variant="ghost" disabled={pos < 0 || pos >= shown.length - 1} onClick={() => go(1)} aria-label="Next paper">
                Next →
              </Button>
              <RDialog.Close asChild>
                <button type="button" className="dlg-x ed-x" aria-label="Close editor">
                  ✕
                </button>
              </RDialog.Close>
            </div>
          </header>

          <div className="ed-tabs" role="tablist" aria-label="Writing">
            {fields.map(f => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={f.key === field}
                className={`ed-tab${fieldText(c, pid, f.key).trim() ? ' has' : ''}`}
                onClick={() => {
                  flush();
                  setField(f.key);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!ro && (
            <div className="ed-tools" role="toolbar" aria-label="Formatting">
              <Tool label="Bold (Ctrl+B)" onClick={run(F.bold)}>
                <b>B</b>
              </Tool>
              <Tool label="Italic (Ctrl+I)" onClick={run(F.italic)}>
                <i>I</i>
              </Tool>
              <Tool label="Underline (Ctrl+U)" onClick={run(F.underline)}>
                <u>U</u>
              </Tool>
              <Tool label="Strike" onClick={run(F.strike)}>
                <s>S</s>
              </Tool>
              <Popover
                label="Text colour"
                trigger={
                  <button type="button" className="tool" aria-label="Text colour">
                    <span className="tool-a">A</span>▾
                  </button>
                }
              >
                <div className="swatch-row">
                  {TXT_COLORS.map(col => (
                    <button key={col} type="button" className="sw" aria-label={`Text colour ${col}`} title={col} style={{ background: `var(--c-${col})` }} onClick={run(v => F.colour(v, col))} />
                  ))}
                </div>
              </Popover>
              <Popover
                label="Highlight"
                trigger={
                  <button type="button" className="tool" aria-label="Highlight">
                    <span className="tool-hl">ab</span>▾
                  </button>
                }
              >
                <div className="swatch-row">
                  {HL_COLORS.map(col => (
                    <button key={col} type="button" className="sw" aria-label={`Highlight ${col}`} title={col} style={{ background: `var(--h-${col})` }} onClick={run(v => F.hl(v, col))} />
                  ))}
                </div>
              </Popover>
              <span className="tool-sep" />
              <Tool label="Heading" onClick={run(v => F.linePrefix(v, '## '))}>
                H
              </Tool>
              <Tool label="Bullet list" onClick={run(v => F.linePrefix(v, '- '))}>
                •
              </Tool>
              <Tool label="Numbered list" onClick={run(v => F.linePrefix(v, '1. '))}>
                1.
              </Tool>
              <Tool label="To-do" onClick={run(v => F.linePrefix(v, '- [ ] '))}>
                ☐
              </Tool>
              <Tool label="Quote" onClick={run(v => F.linePrefix(v, '> '))}>
                ❝
              </Tool>
              <Tool label="Code" onClick={run(F.code)}>
                {'</>'}
              </Tool>
              <Tool label="Link (Ctrl+K)" onClick={run(F.link)}>
                🔗
              </Tool>
              <Tool label="Rule" onClick={run(F.rule)}>
                ―
              </Tool>
              <span className="tool-sep" />
              <Tool label="Inline math (Ctrl+M)" onClick={run(F.inlineMath)}>
                $x$
              </Tool>
              <Tool label="Display math (Ctrl+Shift+M)" onClick={run(F.displayMath)}>
                $$ Eq $$
              </Tool>
              <FormatHelp />
            </div>
          )}

          <div className="ed-split">
            <div className="ed-src">
              {ro ? (
                <pre className="ed-ro">{text}</pre>
              ) : (
                <MdEditor docKey={key} value={text} onChange={onChange} onView={v => (view.current = v)} label={`${fields.find(f => f.key === field)?.label ?? 'Notes'} (Markdown)`} autoFocus />
              )}
            </div>
            <div className="ed-prev" aria-label="Preview">
              {preview.trim() ? <RichText text={preview} /> : <p className="muted small">Preview appears here.</p>}
            </div>
          </div>

          <div className="ed-more">
            {p.abstract && (
              <details>
                <summary>Abstract</summary>
                <p className="ed-abs">{p.abstract}</p>
              </details>
            )}
            {others.length > 0 && (
              <details open>
                <summary>My columns for this paper</summary>
                <dl className="ed-cols">
                  {others.map(d => {
                    const v = colVal(c, pid, d.id);
                    return (
                      <div key={d.id}>
                        <dt>{d.name}</dt>
                        <dd>{isEmptyVal(d, v) ? <span className="muted">—</span> : valText(d, v)}</dd>
                      </div>
                    );
                  })}
                </dl>
                <p className="muted small">Editing these comes in Phase 4.</p>
              </details>
            )}
          </div>

          <footer className="ed-foot">
            <label className="ed-out">
              <input type="checkbox" checked={isOut} disabled={ro} onChange={e => session.engine.apply(e.target.checked ? tickOps(c, [pid]) : untickOps(c, [pid]))} />
              Not required
            </label>
            <Tip text="PDF viewer arrives in Phase 7">
              <span>
                <Button size="sm" disabled>
                  Open PDF
                </Button>
              </span>
            </Tip>
            <span className="muted small ed-saved">{ro ? 'Read-only' : 'Saves as you type'}</span>
            <RDialog.Close asChild>
              <Button size="sm" variant="primary">
                Done
              </Button>
            </RDialog.Close>
          </footer>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tip text={label}>
      <button type="button" className="tool" aria-label={label} onMouseDown={e => e.preventDefault()} onClick={onClick}>
        {children}
      </button>
    </Tip>
  );
}

const SYNTAX: [string, string][] = [
  ['**bold**  *italic*  ~~strike~~', 'Markdown'],
  ['++underline++', 'underline'],
  ['{red|text}', 'colour: red orange green blue purple teal gray'],
  ['==text==', 'yellow highlight'],
  ['{hl-green|text}', 'highlight: yellow green blue pink orange'],
  ['$x$  ·  $$ … $$', 'LaTeX inline · display'],
  ['\\$', 'a literal dollar'],
  ['- item · 1. item · - [ ] task · > quote · ## head · [t](url)', 'Markdown'],
  ['Ctrl+B I U K · Ctrl+Shift+H · Ctrl+M · Ctrl+Shift+M', 'shortcuts'],
];
function FormatHelp() {
  return (
    <Popover
      label="Formatting help"
      align="end"
      trigger={
        <button type="button" className="tool" aria-label="Formatting help">
          ?
        </button>
      }
    >
      <div className="help-grid">
        {SYNTAX.map(([a, b]) => (
          <div key={a} className="help-row">
            <code>{a}</code>
            <span>{b}</span>
          </div>
        ))}
        <p className="muted small" style={{ margin: 0 }}>
          Select the whole $…$ before adding a colour.
        </p>
      </div>
    </Popover>
  );
}
