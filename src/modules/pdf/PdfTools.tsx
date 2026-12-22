import { Ico, X } from '../../ui/icons';
import { lazy, useEffect, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { Button, Dialog, Menu } from '../../ui/ui';
import { useLookup } from '../add_paper/AddPaperPanel';
import { ingest, summary, usePdfAsk, usePdfChoice, usePdfLog } from './ingest';
import { usePdfViewer } from './viewerStore';
import { useDetails } from '../details/store';
import { addMediaFiles } from '../media/MediaSection';
import { kindOf } from '../media/media';
import './pdf.css';

const PdfViewer = lazy(() => import('./viewer/PdfViewer').then(m => ({ default: m.PdfViewer })));

/** Hidden file inputs shared by "+ PDFs", "Import a folder" and the row "+ PDF". */
let pickFor: ((files: File[]) => void) | null = null;
export function pickPdfs(cb: (files: File[]) => void) {
  pickFor = cb;
  document.getElementById('rl-pdf-input')?.click();
}

/** Top bar: + PDFs (files / folder), full-window drop zone, PDF log, full-screen viewer. */
export function PdfTools({ session }: { session: DbSession | null }) {
  const lookup = useLookup();
  const [drag, setDrag] = useState(false);
  const depth = useRef(0);
  const run = (files: File[], forPid?: string) => session && void ingest(session, files, lookup.lookup, forPid);

  useEffect(() => {
    if (!session) return;
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth.current++;
      setDrag(true);
    };
    const leave = (e: DragEvent) => {
      if (!has(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDrag(false);
    };
    const over = (e: DragEvent) => has(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDrag(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      // images / videos (no PDFs) go to the paper open in the Details panel
      const pid = useDetails.getState().pid;
      if (pid && !files.some(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf') && files.some(f => kindOf(f))) {
        const L = usePdfLog.getState();
        const id = L.add('Images / videos');
        void addMediaFiles(session, pid, files, m => L.set(id, { st: m.startsWith('Added') ? 'attached' : m.startsWith('Uploading') ? 'busy' : 'error', text: m }));
        return;
      }
      run(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, lookup]);

  if (!session) return null;
  const ro = session.engine.readOnly;
  return (
    <>
      <input
        id="rl-pdf-input"
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        aria-label="Choose PDFs"
        onChange={e => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = '';
          (pickFor ?? (f => run(f)))(fs);
          pickFor = null;
        }}
      />
      <input
        id="rl-pdf-folder"
        type="file"
        hidden
        aria-label="Choose a folder of PDFs"
        {...{ webkitdirectory: '', directory: '' }}
        onChange={e => {
          const fs = [...(e.target.files ?? [])].filter(f => /\.pdf$/i.test(f.name));
          e.target.value = '';
          run(fs);
        }}
      />
      <Menu
        label="Add PDFs"
        trigger={
          <Button size="sm" disabled={ro}>
            + PDFs
          </Button>
        }
        items={[
          { label: 'Choose PDFs…', onSelect: () => pickPdfs(f => run(f)) },
          { label: 'Import a folder of PDFs…', onSelect: () => document.getElementById('rl-pdf-folder')?.click() },
        ]}
      />
      {drag && (
        <div className="dropzone" aria-hidden="true">
          <div>Drop PDFs to add them{useDetails.getState().pid ? ' · images / videos go to the open paper' : ''}</div>
        </div>
      )}
      <PdfLog />
      <PdfCheck />
      <PdfChoiceDialog />
    </>
  );
}

const ICON = { added: '＋', attached: '✓', exists: '=', review: '?', error: '✗', busy: '…' };
function PdfLog() {
  const { lines, open, close } = usePdfLog();
  const openViewer = usePdfViewer(s => s.open);
  if (!open || !lines.length) return null;
  return (
    <section className="pdflog" aria-label="PDF log" data-testid="pdf-log">
      <div className="pdflog-h">
        <b>PDFs</b>
        <span className="muted small" role="status">
          {summary(lines)}
        </span>
        <button type="button" className="mini" aria-label="Close PDF log" onClick={close}>
          <Ico icon={X} />
        </button>
      </div>
      <ul>
        {lines.map(l => (
          <li key={l.id} className={`pl pl-${l.st}`}>
            <span className="pl-i">{ICON[l.st]}</span>
            <span>
              <span className="pl-f">{l.name}</span> <span className="pl-r">{l.text}</span>
            </span>
            {l.pid && (l.st === 'added' || l.st === 'attached' || l.st === 'exists') && (
              <button type="button" className="linkbtn" onClick={() => openViewer(l.pid!)}>
                Open
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export { PdfViewer };

/** "Is this the right PDF?" before attaching / replacing on a chosen paper. */
function PdfCheck() {
  const ask = usePdfAsk(s => s.ask);
  if (!ask) return null;
  return (
    <Dialog
      open
      onOpenChange={o => !o && ask.answer(false)}
      title="Is this the right PDF?"
      description={ask.fit.reason}
      footer={
        <>
          <Button variant="ghost" onClick={() => ask.answer(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => ask.answer(true)}>
            {ask.replace ? 'Replace anyway' : 'Attach anyway'}
          </Button>
        </>
      }
    >
      <dl className="pdfcheck" data-testid="pdf-check">
        <dt>Paper</dt>
        <dd>{ask.paper}</dd>
        <dt>PDF title</dt>
        <dd>{ask.fit.pdfTitle || <span className="muted">not found</span>}</dd>
        <dt>File</dt>
        <dd className="muted">{ask.file}</dd>
      </dl>
    </Dialog>
  );
}

/** A dropped PDF matched a paper that already has a PDF: replace it, add as a new paper, or skip. */
function PdfChoiceDialog() {
  const ask = usePdfChoice(s => s.ask);
  if (!ask) return null;
  return (
    <Dialog
      open
      onOpenChange={o => !o && ask.answer('skip')}
      title="This paper already has a PDF"
      description="The new file is different. What should happen?"
      footer={
        <>
          <Button variant="ghost" onClick={() => ask.answer('skip')}>
            Skip
          </Button>
          {ask.allowNew && <Button onClick={() => ask.answer('new')}>Add as a new paper</Button>}
          <Button variant="primary" onClick={() => ask.answer('replace')}>
            Replace its PDF
          </Button>
        </>
      }
    >
      <dl className="pdfcheck" data-testid="pdf-choice">
        <dt>Paper</dt>
        <dd>{ask.paper}</dd>
        <dt>PDF title</dt>
        <dd>{ask.pdfTitle || <span className="muted">not found</span>}</dd>
        <dt>File</dt>
        <dd className="muted">{ask.file}</dd>
      </dl>
    </Dialog>
  );
}
