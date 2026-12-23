import { ArrowLeft, ArrowLeftRight, Ico, FileText } from '../../ui/icons';
import { Splitter } from '../../ui/Splitter';
import { useStoredState } from '../../ui/stored';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useApp } from '../../state/app';
import { Button, Menu } from '../../ui/ui';
import type { ModuleDef, ViewProps } from '../types';
import { setSettingOps } from '../list/ops';
import { useLookup } from '../add_paper/AddPaperPanel';
import { PdfTools, PdfViewer, pickPdfs } from './PdfTools';
import { ingest } from './ingest';
import { usePdfViewer } from './viewerStore';
import { currentDbId, pdfHref, plainClick } from '../../router';
import { moduleReaderPanes } from '../registry';
import { isTextBox } from '../../views/DatabaseShell';
import { pdfPattern, removePdfOps, renameAllOps } from './files';
import { pdfCache } from './cache';
import type { Paper } from '../../core/model';
import type { DbSession } from '../../core/sync';

function RowPdf({ p, session }: { p: Paper; session: DbSession }) {
  const lookup = useLookup();
  const f = session.engine.collections.files?.[p.id];
  if (f)
    return (
      <span className="pdfb-group">
        <a
          className="pdfb"
          href={pdfHref(currentDbId(), p.id)}
          title={`Open PDF: ${String(f.path)} (Ctrl+click or middle-click: new tab)`}
          onClick={e => {
            if (!plainClick(e)) return; // the browser opens a new tab / window
            e.preventDefault();
            usePdfViewer.getState().open(p.id);
          }}
        >
          <Ico icon={FileText} size={14} /> PDF
        </a>
        {!session.engine.readOnly && (
          <Menu
            label={`PDF options for ${p.title}`}
            align="start"
            trigger={
              <button type="button" className="pdfb pdfb-more" aria-label={`PDF options: ${p.title}`}>
                ▾
              </button>
            }
            items={[
              { label: 'Open in new tab', onSelect: () => window.open(pdfHref(currentDbId(), p.id), '_blank', 'noopener') },
              { label: 'Replace PDF…', onSelect: () => pickPdfs(fs => fs[0] && void ingest(session, [fs[0]], lookup.lookup, p.id, true)) },
              { label: 'Remove PDF', danger: true, onSelect: () => session.engine.apply(removePdfOps(session.engine.collections, p.id), { label: 'Remove PDF' }) },
            ]}
          />
        )}
      </span>
    );
  if (session.engine.readOnly) return null;
  return (
    <button type="button" className="pdfb add" title="Attach a PDF to this paper" aria-label={`Attach a PDF to ${p.title}`} onClick={() => pickPdfs(fs => fs[0] && void ingest(session, [fs[0]], lookup.lookup, p.id))}>
      + PDF
    </button>
  );
}

/** #/db/<id>/pdf/<paperId>: the reader, full window (its own tab with Ctrl+click). */
/** #/db/<id>/pdf/<paperId>: the reader, full window (its own tab with Ctrl+click). Layouts: PDF · PDF + notes · Notes. */
type Layout = 'pdf' | 'split' | 'notes';
const LAYOUT_KEY = 'rl-reader-layout';
const NOTES_W = 0.42;
function PdfPage({ session, arg }: { session: DbSession; dbId: string; arg: string }) {
  const panes = moduleReaderPanes();
  // PDF + notes: the notes' share of the width and which side they're on (this device, 2.10)
  const [notesW, setNotesW] = useStoredState('rl-reader-notes', NOTES_W);
  const [swap, setSwap] = useStoredState('rl-reader-swap', false);
  const body = useRef<HTMLDivElement>(null);
  const [layout, setLayoutState] = useState<Layout>(() => {
    try {
      return (localStorage.getItem(LAYOUT_KEY) as Layout) || 'split';
    } catch {
      return 'split';
    }
  });
  const setLayout = (l: Layout) => {
    setLayoutState(l);
    try {
      localStorage.setItem(LAYOUT_KEY, l);
    } catch {
      /* private mode */
    }
  };
  // Esc (outside text boxes and dialogs) goes back to the list
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isTextBox(e.target as HTMLElement | null) || document.querySelector('[role="dialog"], [role="menu"]')) return;
      usePdfViewer.getState().close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const doc = session.engine.collections.papers?.[arg];
  if (!doc) return <p className="muted fullpage-msg">This paper is not in the database (deleted?).</p>;
  const pane = panes[0];
  const lay = pane ? layout : 'pdf';
  const close = () => usePdfViewer.getState().close();
  return (
    <div className="reader" data-layout={lay}>
      <header className="reader-head">
        <button type="button" className="reader-back" onClick={close} aria-label="Back to the list (Esc)">
          <Ico icon={ArrowLeft} /> All papers
        </button>
        <span className="reader-title" title={String(doc.title ?? '')}>
          {String(doc.title ?? '')}
        </span>
        {pane && lay === 'split' && (
          <Button variant="ghost" size="sm" aria-label="Swap sides" title="Swap PDF and notes" aria-pressed={swap} onClick={() => setSwap(!swap)}>
            <Ico icon={ArrowLeftRight} />
          </Button>
        )}
        {pane && (
          <div className="seg" role="radiogroup" aria-label="Layout">
            {(
              [
                ['pdf', 'PDF'],
                ['split', 'PDF + notes'],
                ['notes', 'Notes'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={lay === id} onClick={() => setLayout(id)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="reader-body" ref={body} data-swap={swap && lay === 'split' ? '' : undefined}>
        {lay !== 'notes' && (
          <div className="reader-pdf">
            <Suspense fallback={<p className="muted fullpage-msg">Loading the reader…</p>}>
              <PdfViewer session={session} pid={arg} showTitle={false} panel={lay === 'pdf'} />
            </Suspense>
          </div>
        )}
        {pane && lay === 'split' && (
          <Splitter
            className="reader-split"
            label="Resize PDF and notes"
            value={notesW}
            min={0.2}
            max={0.8}
            step={0.02}
            dir={swap ? 1 : -1}
            valueText={`Notes ${Math.round(notesW * 100)} %`}
            fromPointer={x => {
              const r = body.current!.getBoundingClientRect();
              return (swap ? x - r.left : r.right - x) / r.width;
            }}
            onChange={setNotesW}
            onReset={() => setNotesW(NOTES_W)}
          />
        )}
        {pane && lay !== 'pdf' && (
          <div className="reader-notes" style={lay === 'split' ? { flexBasis: `${notesW * 100}%` } : undefined}>
            {pane.render({ session, pid: arg })}
          </div>
        )}
      </div>
    </div>
  );
}

function PdfSettings({ session }: ViewProps) {
  const c = session.engine.collections;
  const library = useApp(s => s.library);
  const cacheMB = useApp(s => Number(s.registry?.settings?.pdfCacheMB ?? 500));
  const [pattern, setPattern] = useState(pdfPattern(c));
  const [msg, setMsg] = useState('');
  const [used, setUsed] = useState(() => pdfCache().totalBytes());
  const ro = session.engine.readOnly;
  return (
    <section className="set-card">
      <h2>PDFs</h2>
      <label className="field" style={{ maxWidth: 420 }}>
        <span>File names: {'{year} {title} {venue} {id}'}</span>
        <input className="input" value={pattern} disabled={ro} onChange={e => setPattern(e.target.value)} onBlur={() => pattern.trim() && pattern !== pdfPattern(c) && session.engine.apply(setSettingOps(c, { pdfPattern: pattern.trim() }), { label: 'PDF name pattern' })} />
      </label>
      <div className="set-row">
        <Button
          size="sm"
          disabled={ro}
          onClick={() => {
            const ops = renameAllOps(session.engine.collections);
            if (!ops.length) return setMsg('All PDF names already follow the pattern.');
            session.engine.apply(ops, { label: 'Rename PDFs to pattern' });
            setMsg(`Renamed ${ops.length / 2} PDFs. Undo puts the old names back.`);
          }}
        >
          Rename all PDFs to pattern
        </Button>
        {msg && (
          <span className="muted small" role="status">
            {msg}
          </span>
        )}
      </div>
      <label className="field" style={{ maxWidth: 260 }}>
        <span>Offline PDF cache (MB, this browser)</span>
        <input className="input" type="number" min={50} step={50} defaultValue={cacheMB} onBlur={e => Number(e.target.value) > 0 && void library?.setSetting('pdfCacheMB', Number(e.target.value))} />
      </label>
      <div className="set-row">
        <span className="muted small">Using {(used / 1048576).toFixed(1)} MB</span>
        <Button size="sm" variant="ghost" onClick={() => void pdfCache().clear().then(() => setUsed(0))}>
          Clear cache
        </Button>
      </div>
    </section>
  );
}

export const pdfModule: ModuleDef = {
  id: 'pdf',
  collections: ['files', 'annotations'],
  toolbarButtons: [{ id: 'pdfs', order: 20, render: ctx => <PdfTools session={ctx.session} /> }],
  pages: [{ id: 'pdf', title: ({ session, arg }) => String(session.engine.collections.papers?.[arg]?.title ?? 'PDF'), component: PdfPage }],
  rowBadges: [{ id: 'pdf', render: (p, ctx) => <RowPdf p={p} session={ctx.session} /> }],
  settingsSections: [{ id: 'pdfs', order: 30, component: PdfSettings }],
};
