import { useEffect, useReducer, useState } from 'react';
import { useApp } from '../state/app';
import type { DbSession } from '../core/sync';
import { headerStats } from '../core/stats';
import { dbHref, navigate, rememberView } from '../router';
import { Button, Menu, Tip } from '../ui/ui';
import { SyncChip } from './SyncChip';
import { DbSettings } from './DbSettings';
import './shell.css';

const NAV: { id: string; label: string; phase?: number }[] = [
  { id: 'list', label: 'List' },
  { id: 'out', label: 'Not required' },
  { id: 'tags', label: 'My tags' },
  { id: 'columns', label: 'My columns' },
  { id: 'history', label: 'History' },
  { id: 'trash', label: 'Trash' },
  { id: 'settings', label: 'Settings' },
];
const COMING: Record<string, { text: string; phase: number }> = {
  list: { text: 'The paper table, search and filters', phase: 2 },
  out: { text: 'Papers ticked “Not required”', phase: 2 },
  tags: { text: 'Rename, recolour and delete your tags', phase: 2 },
  columns: { text: 'Your columns and templates', phase: 4 },
  history: { text: 'Every change, with Revert', phase: 5 },
  trash: { text: 'Deleted items, with Restore', phase: 5 },
};

/** Opens the database session, keeps it running while the view is mounted. */
function useSession(id: string): { session: DbSession | null; error: string } {
  const library = useApp(s => s.library);
  // after a reload the registry arrives a moment later: wait for this database's entry
  const known = useApp(s => !!s.registry?.databases.some(d => d.id === id));
  const [session, setSession] = useState<DbSession | null>(null);
  const [error, setError] = useState('');
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!library || !known) return;
    let alive = true;
    let unsub: (() => void) | undefined;
    library
      .acquire(id)
      .then(async s => {
        if (!alive) return;
        setSession(s);
        unsub = s.subscribe(force);
        s.start();
        await s.pull({ deep: true });
        if (alive) await library.markOpened(id);
      })
      .catch(e => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      unsub?.();
      library.release(id);
    };
  }, [library, id, known]);
  return { session, error };
}

export function DatabaseShell({ id, view }: { id: string; view: string }) {
  const registry = useApp(s => s.registry);
  const entry = registry?.databases.find(d => d.id === id);
  const { session, error } = useSession(id);

  useEffect(() => rememberView(id, view), [id, view]);

  // Ctrl+Z / Ctrl+Shift+Z outside text boxes (inside a text box they undo typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!session || !(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        session.engine.undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        session.engine.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  if (registry && !entry)
    return (
      <div className="shell-missing">
        <p>This database is not in your library.</p>
        <Button onClick={() => navigate('#/')}>Back to databases</Button>
      </div>
    );

  const c = session?.engine.collections ?? {};
  const st = headerStats(c);
  const counts: Record<string, number | undefined> = { list: st.inList, out: st.notRequired, tags: st.tags, columns: st.columns };
  const undo = session?.engine.canUndo() ?? { undo: 0, redo: 0 };
  const others = (registry?.databases ?? []).filter(d => !d.archived && d.id !== id);

  return (
    <div className="shell">
      <aside className="side" aria-label="Database navigation">
        <a className="side-back" href="#/">
          ← All databases
        </a>
        <Menu
          label="Switch database"
          align="start"
          trigger={
            <button type="button" className="side-db" aria-label="Switch database">
              <span aria-hidden="true">{entry?.icon ?? '📚'}</span>
              <span className="side-db-name">{entry?.name ?? '…'}</span>
              <span aria-hidden="true">▾</span>
            </button>
          }
          items={others.length ? others.map(o => ({ label: `${o.icon} ${o.name}`, onSelect: () => navigate(dbHref(o.id)) })) : [{ label: 'No other databases', disabled: true, onSelect: () => undefined }]}
        />
        <nav className="side-nav">
          {NAV.map(n => (
            <a key={n.id} href={dbHref(id, n.id)} className="side-link" aria-current={view === n.id ? 'page' : undefined}>
              <span>{n.label}</span>
              {counts[n.id] !== undefined && <span className="side-count">{counts[n.id]!.toLocaleString()}</span>}
            </a>
          ))}
        </nav>
        <div className="side-foot">{session && <SyncChip session={session} />}</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <input className="input topbar-search" placeholder="Search… (Phase 2)" disabled aria-label="Search" />
          <div className="topbar-actions">
            <Tip text="Undo (Ctrl+Z)">
              <Button variant="ghost" size="sm" aria-label="Undo" disabled={!undo.undo || session?.engine.readOnly} onClick={() => session?.engine.undo()}>
                ↶
              </Button>
            </Tip>
            <Tip text="Redo (Ctrl+Shift+Z)">
              <Button variant="ghost" size="sm" aria-label="Redo" disabled={!undo.redo || session?.engine.readOnly} onClick={() => session?.engine.redo()}>
                ↷
              </Button>
            </Tip>
            <Button size="sm" disabled title="Phase 6">
              + Add paper
            </Button>
            <Button size="sm" disabled title="Phase 7">
              + PDFs
            </Button>
          </div>
        </header>

        {session?.state.kind === 'readonly' && (
          <div className="banner banner-warn" role="alert">
            Saved by a newer app version: read-only.
            <Button size="sm" onClick={() => location.reload()}>
              Update the app
            </Button>
          </div>
        )}
        {error && (
          <div className="banner banner-danger" role="alert">
            {error}
          </div>
        )}

        <section className="stats" aria-label="Stats">
          {(
            [
              [st.inList, 'in the list'],
              [st.notRequired, 'not required'],
              [st.tags, 'my tags'],
              [st.tagged, 'papers I tagged'],
              [st.withNotes, 'papers with my notes'],
              [st.columns, 'my columns'],
            ] as const
          ).map(([v, l]) => (
            <div key={l} className="stat">
              <b>{v.toLocaleString()}</b>
              <span>{l}</span>
            </div>
          ))}
        </section>

        <main className="content" data-testid="view">
          {!session ? (
            <p className="muted">Opening…</p>
          ) : view === 'settings' ? (
            entry && <DbSettings entry={entry} session={session} />
          ) : (
            <div className="coming">
              <h2>{NAV.find(n => n.id === view)?.label ?? 'View'}</h2>
              <p>{COMING[view]?.text ?? 'Not found.'}</p>
              {COMING[view] && <span className="coming-tag">Phase {COMING[view].phase}</span>}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
