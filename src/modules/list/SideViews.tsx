// Sidebar: saved views (named search + filters). Click applies it on the list; ✕ deletes (undoable).
import type { DbSession } from '../../core/sync';
import { dbHref, navigate } from '../../router';
import { Ico, X } from '../../ui/icons';
import { useList } from './store';
import { deleteViewOps, savedViews } from './views';

export function SideViews({ session, dbId }: { session: DbSession; dbId: string }) {
  const active = useList(s => s.activeView);
  const views = savedViews(session.engine.collections);
  if (!views.length) return null;
  return (
    <>
      <span className="side-sec-h">Saved views</span>
      {views.map(v => (
        <div key={v.id} className="side-row">
          <button
            type="button"
            className="side-item"
            aria-current={active === v.id ? 'true' : undefined}
            onClick={() => {
              useList.getState().applyView(v.id, v.q, v.f as never);
              navigate(dbHref(dbId, 'list'));
            }}
          >
            {v.name}
          </button>
          {!session.engine.readOnly && (
            <button type="button" className="side-item-x" aria-label={`Delete view ${v.name}`} title="Delete view" onClick={() => session.engine.apply(deleteViewOps(session.engine.collections, v.id), { label: `Delete view “${v.name}”` })}>
              <Ico icon={X} size={13} />
            </button>
          )}
        </div>
      ))}
    </>
  );
}
