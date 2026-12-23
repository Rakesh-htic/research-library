// "Pen notes" in the paper panel (2.12): how many pages, open the notebook, or start one.
import './ink.css';
import type { DbSession } from '../../core/sync';
import { Ico, PenTool } from '../../ui/icons';
import { Button } from '../../ui/ui';
import { openNotebook } from './link';
import { setSketchPagesOps, sketchPages } from './ink';

export function PenNotesSection({ session, pid }: { session: DbSession; pid: string }) {
  const pages = sketchPages(session.engine.collections, pid);
  const ro = session.engine.readOnly;
  if (!pages && ro) return null;
  return (
    <section className="details-sec">
      <h3>Pen notes</h3>
      <div className="pn-row">
        {pages > 0 ? (
          <>
            <Button size="sm" onClick={() => openNotebook(pid)}>
              <Ico icon={PenTool} /> Open pen notes
            </Button>
            <span className="muted small">{pages === 1 ? '1 page' : `${pages} pages`}</span>
          </>
        ) : (
          <Button
            size="sm"
            onClick={() => {
              session.engine.apply(setSketchPagesOps(session.engine.collections, pid, 1), { label: 'New pen notes' });
              openNotebook(pid);
            }}
          >
            <Ico icon={PenTool} /> + Pen notes
          </Button>
        )}
      </div>
    </section>
  );
}
