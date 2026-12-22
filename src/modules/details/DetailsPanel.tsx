// Paper Details (right of the list, Atelier): everything about one paper without a pop-up.
// Title click opens it; ↑ ↓ move to the previous / next paper in the list; Esc or ✕ closes it.
import { pdfHighlight } from '../../ui/colors';
import { Fragment, useEffect } from 'react';
import type { DbSession } from '../../core/sync';
import { noteText, paperLink, paperRef, toPaper } from '../../core/model';
import { currentDbId, pdfHref, plainClick } from '../../router';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import { ExternalLink, FileText, Ico, PenLine, X } from '../../ui/icons';
import { isTextBox } from '../../views/DatabaseShell';
import { ColumnsForm } from '../columns/ColumnsForm';
import { TagCell } from '../list/TagCell';
import { useList } from '../list/store';
import { useEditor } from '../editor/store';
import { annotationsOf } from '../pdf/annotations';
import { pickPdfs } from '../pdf/PdfTools';
import { ingest } from '../pdf/ingest';
import { usePdfViewer } from '../pdf/viewerStore';
import { useLookup } from '../add_paper/AddPaperPanel';
import { useRecent } from '../recent/recent';
import { ago } from '../../ui/ui';
import { useDetails } from './store';
import { moduleDetailsSections } from '../registry';
import './details.css';

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function DetailsPanel({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const doc = c.papers?.[pid];
  const ro = session.engine.readOnly;
  const lookup = useLookup();
  const recent = useRecent(s => s.items[pid]);
  const close = useDetails(s => s.close);

  // ↑ / ↓ walk the shown list; Esc closes (outside text boxes)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextBox(e.target as HTMLElement | null) || document.querySelector('[role="dialog"]')) return;
      if (e.key === 'Escape') return close();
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
  }, [pid, close]);

  if (!doc) return null;
  const p = toPaper(pid, doc);
  const link = paperLink(p);
  const note = noteText(c, pid);
  const anns = annotationsOf(c, pid);
  const hasPdf = !!c.files?.[pid];
  const meta = [p.authors.slice(0, 4).join(', ') + (p.authors.length > 4 ? ' et al.' : ''), p.venue, p.date.slice(0, 4)].filter(Boolean).join(' · ');

  return (
    <aside className="details" aria-label="Paper details" data-testid="details">
      <div className="details-top">
        <span className="details-kicker">{p.kind || 'Paper'}</span>
        <button type="button" className="details-x" aria-label="Close details" title="Close (Esc)" onClick={close}>
          <Ico icon={X} />
        </button>
      </div>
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

      {moduleDetailsSections().map(sec => (
        <Fragment key={sec.id}>{sec.render({ session, pid })}</Fragment>
      ))}

      <section className="details-sec">
        <h3>Tags</h3>
        <TagCell p={p} session={session} readOnly={ro} />
      </section>

      <section className="details-sec">
        <h3>My columns</h3>
        <ColumnsForm session={session} pid={pid} />
      </section>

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

      {anns.length > 0 && (
        <section className="details-sec">
          <h3>Highlights · {anns.length}</h3>
          <ul className="details-hl">
            {anns.slice(0, 5).map(a => (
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
      )}

      {p.abstract && (
        <details className="details-sec details-abs">
          <summary>Abstract</summary>
          <p>{p.abstract}</p>
        </details>
      )}

      <p className="details-info" data-testid="paper-info">
        {[p.addedAt && `Added ${fmt(p.addedAt)}`, p.source && `from ${p.source}`, recent?.opened && `opened ${ago(recent.opened)}`, recent?.read && `read ${ago(recent.read)}`].filter(Boolean).join(' · ') || 'From the starting list'}
      </p>
    </aside>
  );
}
