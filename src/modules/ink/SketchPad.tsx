// Sketch pages of a paper (handwritten notes): dotted pages you write on with pen, highlighter, eraser.
import { useEffect, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { Button } from '../../ui/ui';
import { Ico, Trash2 } from '../../ui/icons';
import { InkLayer } from './InkLayer';
import { InkToolbar, inkSettings, useInk } from './InkToolbar';
import { addStrokeOps, deleteStrokesOps, removeSketchPageOps, setSketchPagesOps, sketchPages, strokesOf } from './ink';

const RATIO = 1.3; // page height / width

export function SketchPad({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const pages = sketchPages(c, pid);
  const strokes = strokesOf(c, pid, 'sketch');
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
  // turning sketches on starts with the pen
  useEffect(() => {
    if (!ro && !useInk.getState().tool) useInk.getState().set({ tool: 'pen' });
  }, [ro]);
  const addPage = () => session.engine.apply(setSketchPagesOps(c, pid, pages + 1), { label: 'New sketch page' });

  return (
    <div className="sk" ref={box} data-testid="sketchpad">
      {!ro && (
        <div className="sk-bar">
          <InkToolbar />
        </div>
      )}
      {pages === 0 ? (
        !ro && (
          <button type="button" className="np-empty" onClick={addPage}>
            + New sketch page
          </button>
        )
      ) : (
        Array.from({ length: pages }, (_, i) => i + 1).map(n => (
          <figure key={n} className="sk-fig" aria-label={`Sketch page ${n}`}>
            <div className="sk-page" style={{ width: w, height: Math.round(w * RATIO) }}>
            <InkLayer
              strokes={strokes.filter(k => k.page === n)}
              w={w}
              h={Math.round(w * RATIO)}
              ink={ro ? { ...inkSettings(inkUi), tool: null } : inkSettings(inkUi)}
              onAdd={k => session.engine.apply(addStrokeOps({ pid, where: 'sketch', page: n, ...k }).ops, { label: 'Sketch' })}
              onErase={ids => session.engine.apply(deleteStrokesOps(ids), { label: 'Erase sketch' })}
            />
            </div>
            <figcaption className="sk-cap">
              <span>Page {n}</span>
              {!ro && (
                <button type="button" className="mini" aria-label={`Delete sketch page ${n}`} title="Delete this page (Undo brings it back)" onClick={() => session.engine.apply(removeSketchPageOps(session.engine.collections, pid, n), { label: 'Delete sketch page' })}>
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
