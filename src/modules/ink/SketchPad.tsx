// Pen notes beside the reader's notes (the "Pen notes" tab): the pages at the pane's width, plus
// "Full screen" for the notebook (2.12). Same pages, pens and paper as the notebook.
import { useEffect, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { Button } from '../../ui/ui';
import { Ico, Maximize2, Trash2 } from '../../ui/icons';
import { InkPage } from './InkPage';
import { InkToolbar, inkSettings, useInk } from './InkToolbar';
import { openNotebook } from './link';
import { itemsOf, pagePaper, pageRatio, removeSketchPageOps, setSketchPagesOps, sketchPages, strokesOf } from './ink';

export function SketchPad({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const pages = sketchPages(c, pid);
  const strokes = strokesOf(c, pid, 'sketch');
  const items = itemsOf(c, pid, 'sketch');
  const ratio = pageRatio(c, pid);
  const inkUi = useInk();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(440);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro2 = new ResizeObserver(() => setW(Math.max(240, Math.min(760, el.clientWidth))));
    ro2.observe(el);
    return () => ro2.disconnect();
  }, []);
  // turning pen notes on starts with the pen
  useEffect(() => {
    if (!ro && !useInk.getState().tool) useInk.getState().set({ tool: 'pen' });
  }, [ro]);
  const addPage = () => session.engine.apply(setSketchPagesOps(c, pid, pages + 1), { label: 'New page' });
  const cfg = ro ? { ...inkSettings(inkUi), tool: null } : inkSettings(inkUi);

  return (
    <div className="sk" ref={box} data-testid="sketchpad">
      <div className="sk-top">
        {!ro && (
          <div className="sk-bar">
            <InkToolbar pages />
          </div>
        )}
        {pages > 0 && (
          <Button size="sm" variant="ghost" onClick={() => openNotebook(pid)} title="Big pages, zoom, page list, paper styles">
            <Ico icon={Maximize2} /> Full screen
          </Button>
        )}
      </div>
      {pages === 0 ? (
        !ro && (
          <button type="button" className="np-empty" onClick={addPage}>
            + New page
          </button>
        )
      ) : (
        Array.from({ length: pages }, (_, i) => i + 1).map(n => (
          <figure key={n} className="sk-fig" aria-label={`Pen notes page ${n}`}>
            <InkPage session={session} pid={pid} n={n} w={w} ratio={ratio} paper={pagePaper(c, pid, n)} strokes={strokes.filter(k => k.page === n)} items={items.filter(b => b.page === n)} ink={cfg} />
            <figcaption className="sk-cap">
              <span>Page {n}</span>
              {!ro && (
                <button type="button" className="mini" aria-label={`Delete page ${n}`} title="Delete this page (Undo brings it back)" onClick={() => session.engine.apply(removeSketchPageOps(session.engine.collections, pid, n), { label: 'Delete page' })}>
                  <Ico icon={Trash2} size={14} />
                </button>
              )}
            </figcaption>
          </figure>
        ))
      )}
      {!ro && pages > 0 && (
        <Button size="sm" onClick={addPage}>
          + Page
        </Button>
      )}
    </div>
  );
}
