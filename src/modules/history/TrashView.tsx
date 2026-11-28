import { useState } from 'react';
import { Button } from '../../ui/ui';
import type { ViewProps } from '../types';
import { restoreOps, trashOf } from './history';
import { useHistory } from './useHistory';
import { ActRow } from './ActRow';
import './history.css';

/** Everything you deleted, newest first. Restore puts it back; Empty trash only deletes trashed PDF files. */
export function TrashView({ session }: ViewProps) {
  const { events, error } = useHistory(session);
  const [arm, setArm] = useState(false);
  const [msg, setMsg] = useState('');
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const acts = events ? trashOf(events, c) : [];
  const restore = (i: number) => {
    const a = acts[i]!;
    const ops = restoreOps(a, session.engine.collections);
    if (ops.length) session.engine.apply(ops, { by: 'restore', label: 'Restore from trash', ref: a.act });
    setMsg('Restored. Undo removes it again.');
  };
  const empty = () => {
    if (!arm) {
      setArm(true);
      window.setTimeout(() => setArm(false), 4000);
      return;
    }
    setArm(false);
    // trashed PDFs are deleted in Drive; everything else stays in the log
    const ids = acts.flatMap(a => a.events.filter(e => e.op === 'file' && e.kind === 'trash' && e.driveId).map(e => (e as { driveId: string }).driveId));
    void Promise.all(ids.map(id => session.deleteFile(id).catch(() => undefined)));
    session.engine.purge(acts.map(a => a.act));
    setMsg(`Trash emptied (${acts.length}${ids.length ? `, ${ids.length} PDF${ids.length > 1 ? 's' : ''} deleted` : ''}). The history still has every change.`);
  };
  return (
    <div className="hist">
      <div className="hist-head">
        <p className="muted">Everything you deleted, newest first. Restore puts it back.</p>
        {!ro && acts.length > 0 && (
          <Button size="sm" variant="danger" onClick={empty}>
            {arm ? 'Click again: empty trash for good' : 'Empty trash'}
          </Button>
        )}
      </div>
      {msg && (
        <p className="note" role="status">
          {msg}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      {!events ? (
        <p className="muted">Loading…</p>
      ) : acts.length ? (
        <ul className="hl" data-testid="trash">
          {acts.map((a, i) => (
            <ActRow
              key={a.act}
              a={a}
              c={c}
              action={
                !ro && (
                  <Button size="sm" variant="ghost" onClick={() => restore(i)}>
                    Restore
                  </Button>
                )
              }
            />
          ))}
        </ul>
      ) : (
        <p className="muted">Trash is empty.</p>
      )}
      <p className="muted small">Emptying the trash deletes trashed PDF files. The history log keeps a record of every change, including deleted text.</p>
    </div>
  );
}
