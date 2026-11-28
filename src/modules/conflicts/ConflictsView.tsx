import { toPaper } from '../../core/model';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import { useEditor } from '../editor/store';
import type { ViewProps } from '../types';
import { conflictsOf, fieldLabel, getAt, resolveOps, type Choice, type Conflict } from './conflicts';
import './conflicts.css';

const show = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v));

/** Review text that was changed on two devices. */
export function ConflictsView({ session }: ViewProps) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const list = conflictsOf(c);
  const resolve = (x: Conflict, how: Choice) => session.engine.apply(resolveOps(session.engine.collections, x, how), { label: 'Resolve conflict' });
  return (
    <div className="cf">
      <p className="muted">The same text was changed on two devices. This device's text was kept; the other one is below. Choose what to keep.</p>
      {!list.length && <p className="muted">No conflicts.</p>}
      {list.map(x => {
        const title = c.papers?.[x.docId] ? toPaper(x.docId, c.papers[x.docId]!).title : x.docId;
        const now = getAt(c[x.col]?.[x.docId], x.path);
        return (
          <article key={x.id} className="cf-item" data-testid="conflict">
            <header>
              <b>{title}</b> <span className="muted small">· {fieldLabel(c, x)} · {new Date(x.t).toLocaleString()}</span>
              {x.col === 'notes' && (
                <Button size="sm" variant="ghost" onClick={() => useEditor.getState().open(x.docId, 'n')}>
                  Open in editor
                </Button>
              )}
            </header>
            <div className="cf-both">
              <section>
                <h3>This device (kept)</h3>
                <RichText text={show(now)} />
              </section>
              <section>
                <h3>Other device</h3>
                <RichText text={show(x.remote)} />
              </section>
            </div>
            {!ro && (
              <footer>
                <Button size="sm" onClick={() => resolve(x, 'keep')}>
                  Keep this device's
                </Button>
                <Button size="sm" onClick={() => resolve(x, 'other')}>
                  Use the other
                </Button>
                <Button size="sm" variant="primary" onClick={() => resolve(x, 'both')}>
                  Keep both
                </Button>
              </footer>
            )}
          </article>
        );
      })}
    </div>
  );
}
