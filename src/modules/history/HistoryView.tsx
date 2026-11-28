import { useState } from 'react';
import { Button } from '../../ui/ui';
import type { ViewProps } from '../types';
import { actsOf, restoreBackupOps } from './history';
import { BY, type RLEvent } from '../../core/schemas';
import type { ImportedEvent } from '../../io/types';
import { useHistory } from './useHistory';
import { ActRow } from './ActRow';
import './history.css';

const PAGE = 60;

/** Every change, newest first. Revert undoes one change, even an old one; nothing is ever lost. */
export function HistoryView({ session }: ViewProps) {
  const { events, error, reload } = useHistory(session);
  const [n, setN] = useState(PAGE);
  const [msg, setMsg] = useState('');
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const acts = events ? actsOf(events) : [];
  const revert = (act: string) => {
    try {
      const r = session.engine.revert(act);
      setMsg(r.act ? 'Reverted. Undo brings it back.' : 'Nothing to revert: already as before.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="hist">
      <div className="hist-head">
        <p className="muted">Every change, newest first. Revert undoes one change, even an old one. Nothing is ever lost.</p>
        <Button size="sm" variant="ghost" onClick={reload}>
          Refresh
        </Button>
      </div>
      {msg && (
        <p className="note" role="status">
          {msg}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      {!events ? (
        <p className="muted">Loading history…</p>
      ) : acts.length ? (
        <ul className="hl" data-testid="history">
          {acts.slice(0, n).map(a => (
            <ActRow
              key={a.act}
              a={a}
              c={c}
              action={
                !ro && (
                  <Button size="sm" variant="ghost" onClick={() => revert(a.act)}>
                    Revert
                  </Button>
                )
              }
            />
          ))}
        </ul>
      ) : (
        <p className="muted">No changes yet.</p>
      )}
      {acts.length > n && (
        <Button size="sm" onClick={() => setN(n + PAGE)}>
          Show older
        </Button>
      )}
      <ImportedHistory session={session} />
      <Backups session={session} />
    </div>
  );
}

/** Read-only log brought in by an import (e.g. the desktop app's .history/events.jsonl). */
function ImportedHistory({ session }: { session: ViewProps['session'] }) {
  const c = session.engine.collections;
  const sources = (c.imported?.history?.sources as { app: string; importedAt: string; events: ImportedEvent[] }[] | undefined) ?? [];
  const [n, setN] = useState(PAGE);
  if (!sources.length) return null;
  const events = sources.flatMap((s, si) =>
    s.events.map((e, i) => ({ ...e, id: `imp${si}-${i}`, by: (BY as readonly string[]).includes(e.by) ? e.by : 'user', docId: e.docId ?? '', before: e.before ?? null, after: e.after ?? null }) as unknown as RLEvent),
  );
  const acts = actsOf(events);
  return (
    <details className="set-card backups" data-testid="imported-history">
      <summary>Imported history ({events.length} changes, read-only)</summary>
      <p className="muted small">The log of the app this data came from. It is kept as a record; it can't be reverted.</p>
      <ul className="hl">
        {acts.slice(0, n).map(a => (
          <ActRow key={a.act} a={a} c={c} />
        ))}
      </ul>
      {acts.length > n && (
        <Button size="sm" onClick={() => setN(n + PAGE)}>
          Show older
        </Button>
      )}
    </details>
  );
}

function Backups({ session }: { session: ViewProps['session'] }) {
  const [list, setList] = useState<{ day: string; fileId: string }[] | null>(null);
  const [arm, setArm] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const ro = session.engine.readOnly;
  const load = () =>
    session
      .listBackups()
      .then(setList)
      .catch(e => setMsg(e instanceof Error ? e.message : String(e)));
  const restore = async (b: { day: string; fileId: string }) => {
    if (arm !== b.fileId) {
      setArm(b.fileId);
      window.setTimeout(() => setArm(a => (a === b.fileId ? null : a)), 4000);
      return;
    }
    setArm(null);
    try {
      const data = await session.readBackup(b.fileId);
      const ops = restoreBackupOps(session.engine.collections, data);
      if (!ops.length) return setMsg(`Already the same as the backup of ${b.day}.`);
      session.engine.apply(ops, { by: 'restore', label: `Restore backup ${b.day}` });
      setMsg(`Restored the backup of ${b.day} (${ops.length} changes). Undo brings back what you had.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <details className="set-card backups" onToggle={e => (e.currentTarget as HTMLDetailsElement).open && !list && void load()}>
      <summary>Daily backups</summary>
      <p className="muted small">One copy per day you work, newest 30 kept in your Drive folder “backups”. Restoring is one undoable change.</p>
      {msg && (
        <p className="note" role="status">
          {msg}
        </p>
      )}
      {!list ? (
        <p className="muted small">Loading…</p>
      ) : list.length ? (
        <ul className="bk">
          {list.map(b => (
            <li key={b.fileId}>
              <span>{b.day}</span>
              {!ro && (
                <Button size="sm" variant={arm === b.fileId ? 'danger' : 'ghost'} onClick={() => void restore(b)}>
                  {arm === b.fileId ? 'Click again to restore' : 'Restore'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No backups yet. The first one is written on the first save of the day.</p>
      )}
    </details>
  );
}
