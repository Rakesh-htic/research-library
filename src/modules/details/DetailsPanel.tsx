// Paper Details (right of the list, Atelier): everything about one paper without a pop-up.
// Title click opens it; ↑ ↓ move to the previous / next paper in the list; Esc or ✕ closes it.
// 2.10: drag the left edge to resize, full screen (with the PDF beside), sections and their order per template
// (Layout → Paper panel).
import { pdfHighlight } from '../../ui/colors';
import { Fragment, Suspense, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DbSession } from '../../core/sync';
import { noteText, paperLink, paperRef, toPaper } from '../../core/model';
import { currentDbId, dbHref, pdfHref, plainClick } from '../../router';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import { ExternalLink, FileText, Ico, Maximize2, Minimize2, PenLine, X } from '../../ui/icons';
import { Splitter } from '../../ui/Splitter';
import { useStoredState } from '../../ui/stored';
import { isTextBox } from '../../views/DatabaseShell';
import { ColumnsForm } from '../columns/ColumnsForm';
import { TagCell } from '../list/TagCell';
import { useList } from '../list/store';
import { useEditor } from '../editor/store';
import { annotationsOf } from '../pdf/annotations';
import { PdfViewer, pickPdfs } from '../pdf/PdfTools';
import { ingest } from '../pdf/ingest';
import { usePdfViewer } from '../pdf/viewerStore';
import { useLookup } from '../add_paper/AddPaperPanel';
import { useRecent } from '../recent/recent';
import { ago } from '../../ui/ui';
import { useDetails } from './store';
import { moduleDetailsSections } from '../registry';
import { arrange, CORE_SECTIONS, detailsLayout, setPaperTemplateOps, templateFor, type SectionInfo } from './layout';
import './details.css';

/** Every section the panel can show: the modules' and its own (Layout → Paper panel). */
export const detailSections = (): SectionInfo[] => [...moduleDetailsSections().map(s => ({ id: s.id, label: s.label ?? s.id, order: s.order })), ...CORE_SECTIONS];
const W = 380; // default width (px)
const PDF_W = 0.5; // full screen: the PDF's share of the width

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function DetailsPanel({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const doc = c.papers?.[pid];
  const ro = session.engine.readOnly;
  const lookup = useLookup();
  const recent = useRecent(s => s.items[pid]);
  const close = useDetails(s => s.close);
  // size and full screen: this device (2.10)
  const [w, setW] = useStoredState('rl-details-w', W);
  const [full, setFull] = useStoredState('rl-details-full', false);
  const [pdfBeside, setPdfBeside] = useStoredState('rl-details-pdf', true);
  const [pdfW, setPdfW] = useStoredState('rl-details-pdf-w', PDF_W);
  const box = useRef<HTMLElement>(null);
  const split = useRef<HTMLDivElement>(null);

  // ↑ / ↓ walk the shown list; Esc leaves full screen, then closes (outside text boxes)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextBox(e.target as HTMLElement | null) || document.querySelector('[role="dialog"]')) return;
      if (e.key === 'Escape') return full ? setFull(false) : close();
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const ids = useList.getState().shown;
      const i = ids.indexOf(pid);
      const next = ids[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        e.preventDefault();
        useDetails.getState().open(next);
        document.querySelector(`tr[data-pid="${CSS.escape(next)}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pid, close, full, setFull]);

  if (!doc) return null;
  const p = toPaper(pid, doc);
  const link = paperLink(p);
  const note = noteText(c, pid);
  const anns = annotationsOf(c, pid);
  const hasPdf = !!c.files?.[pid];
  const meta = [p.authors.slice(0, 4).join(', ') + (p.authors.length > 4 ? ' et al.' : ''), p.venue, p.date.slice(0, 4)].filter(Boolean).join(' · ');
  const layout = detailsLayout(c);
  const tpl = templateFor(layout, pid);
  const mods = new Map(moduleDetailsSections().map(sec => [sec.id, sec]));

  const core: Record<string, () => ReactNode> = {
    tags: () => (
      <section className="details-sec">
        <h3>Tags</h3>
        <TagCell p={p} session={session} readOnly={ro} />
      </section>
    ),
    columns: () => (
      <section className="details-sec">
        <h3>My columns</h3>
        <ColumnsForm session={session} pid={pid} />
      </section>
    ),
    notes: () => (
      <section className="details-sec">
        <h3>My notes</h3>
        {note.trim() ? (
          <div className="details-note" role="button" tabIndex={0} title="Click to edit" onClick={e => !(e.target as HTMLElement).closest('a') && useEditor.getState().open(pid, 'n')} onKeyDown={e => e.key === 'Enter' && useEditor.getState().open(pid, 'n')}>
            <RichText text={note} cacheKey={`${pid}::n`} />
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => useEditor.getState().open(pid, 'n')}>
            + Write notes
          </button>
        )}
      </section>
    ),
    highlights: () =>
      anns.length > 0 && (
        <section className="details-sec">
          <h3>Highlights · {anns.length}</h3>
          <ul className="details-hl">
            {anns.slice(0, full ? 50 : 5).map(a => (
              <li key={a.id}>
                <button type="button" onClick={() => usePdfViewer.getState().open(pid, a.page)} title="Open the PDF at this highlight">
                  <span className="details-hl-dot" style={{ background: pdfHighlight(a.color) }} />
                  <span className="details-hl-q">“{a.quote.length > 160 ? a.quote.slice(0, 158) + '…' : a.quote}”</span>
                  <span className="details-hl-p">p. {a.page}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ),
    abstract: () =>
      p.abstract && (
        <details className="details-sec details-abs" open={full || undefined}>
          <summary>Abstract</summary>
          <p>{p.abstract}</p>
        </details>
      ),
    info: () => (
      <p className="details-info" data-testid="paper-info">
        {[p.addedAt && `Added ${fmt(p.addedAt)}`, p.source && `from ${p.source}`, recent?.opened && `opened ${ago(recent.opened)}`, recent?.read && `read ${ago(recent.read)}`].filter(Boolean).join(' · ') || 'From the starting list'}
      </p>
    ),
  };
  const sections = arrange(detailSections(), tpl)
    .filter(sec => sec.shown)
    .map(sec => <Fragment key={sec.id}>{core[sec.id] ? core[sec.id]!() : mods.get(sec.id)?.render({ session, pid })}</Fragment>);
  const withPdf = full && pdfBeside && hasPdf;

  const content = (
    <div className="details-body">
      <h2 className="details-title">{p.title}</h2>
      <p className="details-meta">
        {meta}
        {link && (
          <>
            {' · '}
            <a href={link} target="_blank" rel="noopener noreferrer">
              {paperRef(p)} <Ico icon={ExternalLink} size={12} />
            </a>
          </>
        )}
      </p>

      <div className="details-actions">
        {hasPdf ? (
          <a
            className="btn btn-primary btn-md details-main"
            href={pdfHref(currentDbId(), pid)}
            title="Ctrl+click: new tab"
            onClick={e => {
              if (!plainClick(e)) return;
              e.preventDefault();
              usePdfViewer.getState().open(pid);
            }}
          >
            <Ico icon={FileText} /> Read PDF
          </a>
        ) : (
          !ro && (
            <Button variant="primary" className="details-main" onClick={() => pickPdfs(fs => fs[0] && void ingest(session, [fs[0]], lookup.lookup, pid))}>
              <Ico icon={FileText} /> Attach PDF
            </Button>
          )
        )}
        <Button onClick={() => useEditor.getState().open(pid, 'n')}>
          <Ico icon={PenLine} /> Notes
        </Button>
      </div>

      {sections}

      <p className="details-custom">
        <a href={dbHref(currentDbId(), 'layout')}>Customise this panel…</a>
      </p>
    </div>
  );

  const panel = (
    <aside ref={box} className={full ? 'details details-full' : 'details'} aria-label="Paper details" data-testid="details" style={{ '--details-w': `${w}px` } as CSSProperties}>
      {!full && (
        <Splitter
          className="details-resize"
          label="Resize paper panel"
          value={w}
          min={300}
          max={900}
          step={20}
          dir={-1}
          valueText={`${Math.round(w)} px`}
          fromPointer={x => box.current!.getBoundingClientRect().right - x}
          onChange={setW}
          onReset={() => setW(W)}
        />
      )}
      <div className="details-top">
        <span className="details-kicker">{p.kind || 'Paper'}</span>
        <span className="details-tools">
          {layout.templates.length > 1 && (
            <select
              className="details-tpl"
              aria-label="Panel template"
              title="Panel template for this paper"
              value={tpl.id}
              disabled={ro}
              onChange={e => session.engine.apply(setPaperTemplateOps(c, pid, e.target.value), { label: 'Panel template' })}
            >
              {layout.templates.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {full && hasPdf && (
            <button type="button" className="details-x" aria-label="PDF beside" aria-pressed={pdfBeside} onClick={() => setPdfBeside(!pdfBeside)} title="Show the PDF beside the details">
              <Ico icon={FileText} /> PDF
            </button>
          )}
          <button type="button" className="details-x" aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Back to panel size (Esc)' : 'Full screen'} onClick={() => setFull(!full)}>
            <Ico icon={full ? Minimize2 : Maximize2} />
          </button>
          <button type="button" className="details-x" aria-label="Close details" title="Close (Esc)" onClick={close}>
            <Ico icon={X} />
          </button>
        </span>
      </div>
      {withPdf ? (
        <div className="details-split" ref={split}>
          <div className="details-pdf" style={{ flexBasis: `${pdfW * 100}%` }}>
            <Suspense fallback={<p className="muted">Loading the PDF…</p>}>
              <PdfViewer session={session} pid={pid} embedded showTitle={false} panel={false} />
            </Suspense>
          </div>
          <Splitter
            label="Resize PDF and details"
            value={pdfW}
            min={0.25}
            max={0.75}
            step={0.02}
            valueText={`PDF ${Math.round(pdfW * 100)} %`}
            fromPointer={x => {
              const r = split.current!.getBoundingClientRect();
              return (x - r.left) / r.width;
            }}
            onChange={setPdfW}
            onReset={() => setPdfW(PDF_W)}
          />
          {content}
        </div>
      ) : (
        content
      )}
    </aside>
  );
  // full screen: on top of the page (below the top bar), outside the scrolling list
  return full ? createPortal(panel, document.body) : panel;
}
