import { ColorInput } from '../../ui/ColorPicker';
import { Baseline, ChevronDown, ChevronUp, Code, Columns2, Ellipsis, Eye, Heading, Ico, Link, List, ListOrdered, ListTodo, Minus, PenLine, Quote, Sigma, Table, Trash2, X, type LucideIcon } from '../../ui/icons';
import { useStoredState } from '../../ui/stored';
import * as RDialog from '@radix-ui/react-dialog';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { DbSession } from '../../core/sync';
import { colDefs, paperLink, toPaper } from '../../core/model';
import { ColumnsForm } from '../columns/ColumnsForm';
import '../columns/columns.css';
import { MdEditor } from '../../rich/MdEditor';
import { RichText } from '../../rich/RichText';
import { HL_COLORS, TXT_COLORS } from '../../rich/markdown';
import * as F from '../../rich/format';
import { closeSlash } from '../../rich/slash';
import { Button, Popover, Tip } from '../../ui/ui';
import { useList } from '../list/store';
import { deleteForGoodOps } from '../list/ops';
import { fieldText, fieldValid, setFieldOps, writingFields } from './fields';
import { useEditor } from './store';
import './editor.css';

const SAVE_MS = 500;
const PdfViewer = lazy(() => import('../pdf/viewer/PdfViewer').then(m => ({ default: m.PdfViewer })));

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
  const [showPdf, setShowPdf] = useState(false);
  const [mode, setMode] = useStoredState<ViewMode>('rl-ed-view', 'split');
  const [bar, setBar] = useStoredState('rl-ed-toolbar', true);
  const [more, setMore] = useState(false);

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
  const hasPdf = !!c.files?.[pid];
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
        <RDialog.Content
          className="ed"
          aria-describedby={undefined}
          onOpenAutoFocus={e => e.preventDefault()}
          onEscapeKeyDown={e => {
            // Esc first closes the "/" menu, not the editor
            if (closeSlash(view.current)) e.preventDefault();
          }}
        >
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
              {(p.addedAt || p.source) && (
                <div className="ed-info" data-testid="paper-info">
                  {[p.addedAt && `Added ${new Date(p.addedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`, p.source && `from ${p.source}`].filter(Boolean).join(' · ')}
                  {p.authors.length > 0 && ` · ${p.authors.slice(0, 4).join(', ')}${p.authors.length > 4 ? ' …' : ''}`}
                </div>
              )}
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
                  <Ico icon={X} />
                </button>
              </RDialog.Close>
            </div>
          </header>

          <div className="ed-bar">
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
            <div className="ed-view" role="group" aria-label="View">
              {VIEWS.map(v => (
                <Tip key={v.id} text={v.label}>
                  <button type="button" className="tool" aria-label={v.label} aria-pressed={mode === v.id} onClick={() => setMode(v.id)}>
                    <Ico icon={v.icon} />
                  </button>
                </Tip>
              ))}
              {!ro && mode !== 'preview' && (
                <Tip text={bar ? 'Hide the formatting bar' : 'Show the formatting bar'}>
                  <button type="button" className="tool ed-bar-t" aria-label={bar ? 'Hide formatting bar' : 'Show formatting bar'} aria-expanded={bar} onClick={() => setBar(!bar)}>
                    <Ico icon={Baseline} />
                    <Ico icon={bar ? ChevronUp : ChevronDown} size={12} />
                  </button>
                </Tip>
              )}
            </div>
          </div>

          {!ro && bar && mode !== 'preview' && (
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
                    <span className="tool-a">A</span>
                    <Ico icon={ChevronDown} size={11} />
                  </button>
                }
              >
                <div className="swatch-row">
                  {TXT_COLORS.map(col => (
                    <button key={col} type="button" className="sw" aria-label={`Text colour ${col}`} title={col} style={{ background: `var(--c-${col})` }} onClick={run(v => F.colour(v, col))} />
                  ))}
                  <label className="sw cpick-own" title="Your own colour">
                    <ColorInput label="Text in your own colour" value="#2b4c7e" onPick={hex => run(v => F.colour(v, hex))()} />
                  </label>
                </div>
              </Popover>
              <Popover
                label="Highlight"
                trigger={
                  <button type="button" className="tool" aria-label="Highlight">
                    <span className="tool-hl">ab</span>
                    <Ico icon={ChevronDown} size={11} />
                  </button>
                }
              >
                <div className="swatch-row">
                  {HL_COLORS.map(col => (
                    <button key={col} type="button" className="sw" aria-label={`Highlight ${col}`} title={col} style={{ background: `var(--h-${col})` }} onClick={run(v => F.hl(v, col))} />
                  ))}
                  <label className="sw cpick-own" title="Your own colour">
                    <ColorInput label="Highlight in your own colour" value="#ffd400" onPick={hex => run(v => F.hl(v, hex))()} />
                  </label>
                </div>
              </Popover>
              <span className="tool-sep" />
              <Tool label="Heading" onClick={run(v => F.linePrefix(v, '## '))}>
                <Ico icon={Heading} />
              </Tool>
              <Tool label="Bullet list" onClick={run(v => F.linePrefix(v, '- '))}>
                <Ico icon={List} />
              </Tool>
              <Tool label="To-do" onClick={run(v => F.linePrefix(v, '- [ ] '))}>
                <Ico icon={ListTodo} />
              </Tool>
              <span className="tool-sep" />
              <Tool label="Inline math (Ctrl+M)" onClick={run(F.inlineMath)}>
                <span className="tool-tex">$x$</span>
              </Tool>
              <Tool label="Display math (Ctrl+Shift+M)" onClick={run(F.displayMath)}>
                <Ico icon={Sigma} />
              </Tool>
              <Tool label="Link (Ctrl+K)" onClick={run(F.link)}>
                <Ico icon={Link} />
              </Tool>
              <Popover
                label="More formatting"
                open={more}
                onOpenChange={setMore}
                trigger={
                  <button type="button" className="tool" aria-label="More formatting">
                    <Ico icon={Ellipsis} />
                  </button>
                }
              >
                <div className="tool-menu">
                  {MORE.map(m => (
                    <button
                      key={m.label}
                      type="button"
                      onClick={() => {
                        setMore(false);
                        if (view.current) m.run(view.current);
                      }}
                    >
                      <Ico icon={m.icon} /> {m.label}
                    </button>
                  ))}
                </div>
              </Popover>
              <span className="ed-tools-hint muted small">Type / for more · select text to format</span>
              <FormatHelp />
            </div>
          )}

          <div className={`ed-split mode-${mode}${showPdf && hasPdf ? ' with-pdf' : ''}`}>
            {showPdf && hasPdf && (
              <div className="ed-pdf">
                <Suspense fallback={<p className="muted pdfv-msg">Loading PDF…</p>}>
                  <PdfViewer session={session} pid={pid} embedded onClose={() => setShowPdf(false)} />
                </Suspense>
              </div>
            )}
            <div className="ed-src">
              {ro ? (
                <pre className="ed-ro">{text}</pre>
              ) : (
                <MdEditor docKey={key} value={fieldText(session.engine.collections, pid, field)} onChange={onChange} onView={v => (view.current = v)} label={`${fields.find(f => f.key === field)?.label ?? 'Notes'} (Markdown)`} autoFocus />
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
                <ColumnsForm session={session} pid={pid} />
              </details>
            )}
          </div>

          <footer className="ed-foot">
            {!ro && (
              <Button
                size="sm"
                variant="ghost"
                className="ed-del"
                onClick={() => {
                  flush();
                  session.engine.apply(deleteForGoodOps(session.engine.collections, pid), { label: 'Delete paper' });
                  close();
                }}
              >
                <Ico icon={Trash2} /> Delete paper
              </Button>
            )}
            <Tip text={hasPdf ? 'PDF on the left, notes on the right' : 'No PDF yet: use + PDF on the row'}>
              <span>
                <Button size="sm" disabled={!hasPdf} aria-pressed={showPdf} onClick={() => setShowPdf(!showPdf)}>
                  {showPdf ? 'Hide PDF' : 'Open PDF'}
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

type ViewMode = 'write' | 'split' | 'preview';
const VIEWS: { id: ViewMode; label: string; icon: LucideIcon }[] = [
  { id: 'write', label: 'Write only', icon: PenLine },
  { id: 'split', label: 'Write and preview', icon: Columns2 },
  { id: 'preview', label: 'Preview only', icon: Eye },
];
const MORE: { label: string; icon: LucideIcon; run: (v: EditorView) => unknown }[] = [
  { label: 'Numbered list', icon: ListOrdered, run: v => F.linePrefix(v, '1. ') },
  { label: 'Quote', icon: Quote, run: v => F.linePrefix(v, '> ') },
  { label: 'Code', icon: Code, run: F.code },
  { label: 'Divider', icon: Minus, run: F.rule },
  { label: 'Table', icon: Table, run: v => F.insertText(v, '\n\n| Column | Column |\n| --- | --- |\n|  |  |\n', 4, 6) },
];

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
  ['/', 'at the start of a word: menu of blocks'],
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
