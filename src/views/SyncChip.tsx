import type { DbSession } from '../core/sync';
import { useApp } from '../state/app';
import { dbHref } from '../router';
import '../modules/conflicts/conflicts.css';

/** Saved to Drive ✓ / Saving… / Offline, n waiting / Error (retry) / … */
export function SyncChip({ session }: { session: DbSession }) {
  const reauth = useApp(s => s.reauth);
  const s = session.state;
  const n = 'pending' in s ? s.pending : 0;
  const waiting = n ? `, ${n} change${n > 1 ? 's' : ''} waiting` : '';
  let tone = 'ok';
  let text = '';
  let action: { label: string; run: () => void } | null = null;
  switch (s.kind) {
    case 'loading':
      text = 'Loading…';
      tone = 'busy';
      break;
    case 'saved':
      text = 'Saved to Drive ✓';
      break;
    case 'saving':
      text = 'Saving…';
      tone = 'busy';
      break;
    case 'offline':
      text = `Offline${waiting}`;
      tone = 'warn';
      action = { label: 'Retry', run: () => void session.flush() };
      break;
    case 'auth':
      text = `Sync paused${waiting}`;
      tone = 'warn';
      action = { label: 'Resume', run: () => void reauth() };
      break;
    case 'error':
      text = `Error${waiting}`;
      tone = 'bad';
      action = { label: 'Retry', run: () => void session.flush() };
      break;
    case 'missing':
      text = 'Deleted in Drive';
      tone = 'bad';
      action = { label: 'Recreate from this device', run: () => void session.recreate() };
      break;
    case 'readonly':
      text = 'Read-only';
      tone = 'warn';
      break;
  }
  const nConf = Object.keys(session.engine.collections.conflicts ?? {}).length;
  return (
    <>
    <div className={`sync sync-${tone}`} role="status" aria-live="polite" data-testid="sync" data-state={s.kind} title={s.kind === 'error' ? s.message : undefined}>
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-text">{text}</span>
      {action && (
        <button type="button" className="sync-act" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
    {nConf > 0 && (
      <a className="sync-conflicts" href={dbHref(session.info.dbId, 'conflicts')} data-testid="conflict-link">
        {nConf} conflict{nConf > 1 ? 's' : ''}: review
      </a>
    )}
    </>
  );
}
