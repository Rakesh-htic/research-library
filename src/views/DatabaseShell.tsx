import { Ico, Info, PanelLeft, Redo2, Undo2, type LucideIcon } from '../ui/icons';
import { AppBar, type Crumb } from './AppBar';
import { Suspense, lazy, useEffect, useReducer, useState } from 'react';
import { useApp } from '../state/app';
import type { DbSession } from '../core/sync';
import { headerStats } from '../core/stats';
import { dbHref, navigate, rememberView } from '../router';
import { Button, Menu, Popover, Tip } from '../ui/ui';
import { SyncChip } from './SyncChip';
import { DbSettings } from './DbSettings';
import { useSidebar, useStatsBar, VIEW_ICONS } from './sidebar';
import { moduleLayout, moduleOnOpen, modulePages, moduleSideSections, moduleSettings, moduleToolbar, moduleViews } from '../modules/registry';
import { SearchBox } from '../modules/list/SearchBox';
import { useList } from '../modules/list/store';
import { useEditor } from '../modules/editor/store';
import { useDetails } from '../modules/details/store';
import { useCurrent } from '../palette/current';

// the editor (CodeMirror) loads on first use
const Editor = lazy(() => import('../modules/editor/Editor').then(m => ({ default: m.Editor })));
import type { Collections } from '../core/schemas';
import './shell.css';

/** Sidebar: module views first (by order), then the shell's own views. */
function navItems(): { id: string; label: string; icon?: LucideIcon | string; order: number; count?: (c: Collections) => number }[] {
  const shell = [
    { id: 'history', label: 'History', order: 80 },
    { id: 'trash', label: 'Trash', order: 85 },
    { id: 'layout', label: 'Layout', order: 98 },
    { id: 'settings', label: 'Settings', order: 99 },
  ];
  const mods = moduleViews();
  return [...mods, ...shell.filter(s => !mods.some(m => m.id === s.id))].sort((a, b) => a.order - b.order);
}
const COMING: Record<string, { text: string; phase: number }> = {
  history: { text: 'Every change, with Revert', phase: 5 },
  trash: { text: 'Deleted items, with Restore', phase: 5 },
};

/** Inside a text box Ctrl+Z undoes typing; checkboxes and buttons use the app's undo. */
export function isTextBox(t: HTMLElement | null): boolean {
  if (!t) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test((t as HTMLInputElement).type);
}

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
    let current: DbSession | null = null;
    library
      .acquire(id)
      .then(async s => {
        if (!alive) return;
        setSession(s);
        current = s;
        unsub = s.subscribe(force);
        s.start();
        await s.pull({ deep: true });
        if (alive) await library.markOpened(id);
      })
      .catch(e => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      unsub?.();
      if (current) library.refreshStats(id, current.engine.collections);
      library.release(id);
    };
  }, [library, id, known]);
  return { session, error };
}

const RETIRED = ['out', 'tags', 'columns'];

export function DatabaseShell({ id, view: rawView, arg }: { id: string; view: string; arg?: string }) {
  // #/db/<id>/paper/<pid> = the list with that paper open in the editor
  const view = rawView === 'paper' ? 'list' : rawView;
  const registry = useApp(s => s.registry);
  const entry = registry?.databases.find(d => d.id === id);
  const fullDrive = useApp(s => s.fullDrive);
  const askFull = useApp(s => s.requestFullDrive);
  const { session, error } = useSession(id);
  const editorOpen = useEditor(s => !!s.pid);
  const { min, toggle: toggleSide } = useSidebar();
  const { on: statsOn, set: setStats } = useStatsBar();
  // load the editor in the background so the first "+ Write" is instant (no lost keystrokes)
  useEffect(() => {
    if (!session) return;
    const t = window.setTimeout(() => void import('../modules/editor/Editor'), 800);
    return () => window.clearTimeout(t);
  }, [session]);
  // module tidy-ups once per open session (Not required → tag, trash auto-clear)
  useEffect(() => {
    if (session && !session.engine.readOnly) moduleOnOpen().forEach(f => f(session));
  }, [session]);
  useEffect(() => {
    useCurrent.setState({ session, dbId: session ? id : '' });
    return () => useCurrent.setState({ session: null, dbId: '' });
  }, [session, id]);

  // views that became panels (Not required, My tags, My columns): old links open the list
  useEffect(() => {
    if (RETIRED.includes(view)) navigate(dbHref(id, 'list'));
  }, [id, view]);
  useEffect(() => rememberView(id, RETIRED.includes(view) ? 'list' : view), [id, view]);
  useEffect(() => {
    useList.getState().reset(id);
    useEditor.getState().close();
    useDetails.getState().close();
  }, [id]);

  // Ctrl+Z / Ctrl+Shift+Z outside text boxes (inside a text box they undo typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!session || !(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (isTextBox(t)) return;
      const k = e.key.toLowerCase();
      if (k === 'b' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        useSidebar.getState().toggle();
      } else if (k === 'z' && !e.shiftKey) {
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

  // paper address → open it in the editor once the session is there
  useEffect(() => {
    if (session && rawView === 'paper' && arg && session.engine.collections.papers?.[arg]) useDetails.getState().open(arg);
  }, [session, rawView, arg]);
  // closing the Details panel on a paper address goes back to the plain list address
  const detailsPid = useDetails(s => s.pid);
  useEffect(() => {
    if (!detailsPid && rawView === 'paper' && session) location.replace(dbHref(id, 'list'));
  }, [detailsPid, rawView, session, id]);
  const page = arg ? modulePages().find(p => p.id === rawView) : undefined;
  useEffect(() => {
    if (!page || !session || !arg) return;
    const prev = document.title;
    document.title = (page.title?.({ session, arg }) ?? page.id) + ' · Research Library';
    return () => {
      document.title = prev;
    };
  }, [page, session, arg]);

  if (registry && !entry)
    return (
      <div className="shell-missing">
        <p>This database is not in your library.</p>
        <Button onClick={() => navigate('#/')}>Back to databases</Button>
      </div>
    );

  // a module's full-window page (PDF reader): no sidebar or top bar, nothing hidden behind it
  // breadcrumb: the project (click = switch project) › the page you're on
  const others = (registry?.databases ?? []).filter(d => !d.archived && d.id !== id);
  const projectCrumb: Crumb = {
    label: entry?.name ?? '…',
    node: (
      <Menu
        label="Switch database"
        align="start"
        trigger={
          <button type="button" aria-label="Switch database" title={entry?.name}>
            <span aria-hidden="true">{entry?.icon ?? '📚'}</span>
            <span className="crumb-name" data-testid="project-name">
              {entry?.name ?? '…'}
            </span>
            <span aria-hidden="true">▾</span>
          </button>
        }
        items={[
          { label: 'Open this database', onSelect: () => navigate(dbHref(id)) },
          'sep',
          ...(others.length ? others.map(o => ({ label: `${o.icon} ${o.name}`, onSelect: () => navigate(dbHref(o.id)) })) : [{ label: 'No other databases', disabled: true, onSelect: () => undefined }]),
          'sep',
          { label: 'All databases', onSelect: () => navigate('#/') },
        ]}
      />
    ),
  };

  if (page && arg)
    return (
      <div className="fullpage">
        <AppBar crumbs={[projectCrumb, { label: page.crumb ?? 'Reader' }]} right={session && <SyncChip session={session} />} />
        {session ? <page.component session={session} dbId={id} arg={arg} /> : <p className="muted fullpage-msg">{error || 'Opening…'}</p>}
      </div>
    );

  const c = session?.engine.collections ?? {};
  const st = headerStats(c);
  const NAV = navItems();
  const modView = moduleViews().find(v => v.id === view);
  const undo = session?.engine.canUndo() ?? { undo: 0, redo: 0 };
  const viewLabel = NAV.find(n => n.id === view)?.label ?? view;

  return (
    <div className="shell-wrap">
      <a className="skip" href="#content" onClick={e => (e.preventDefault(), document.getElementById('content')?.focus())}>
        Skip to content
      </a>
      <AppBar
        crumbs={[projectCrumb, { label: viewLabel }]}
        lead={
          <Tip text={min ? 'Show sidebar (Ctrl+B)' : 'Hide sidebar (Ctrl+B)'}>
            <Button variant="ghost" size="sm" aria-label={min ? 'Show sidebar' : 'Hide sidebar'} aria-expanded={!min} onClick={toggleSide}>
              <Ico icon={PanelLeft} size={18} />
            </Button>
          </Tip>
        }
        right={
          <>
            <Tip text="Undo (Ctrl+Z)">
              <Button variant="ghost" size="sm" aria-label="Undo" disabled={!undo.undo || session?.engine.readOnly} onClick={() => session?.engine.undo()}>
                <Ico icon={Undo2} />
              </Button>
            </Tip>
            <Tip text="Redo (Ctrl+Shift+Z)">
              <Button variant="ghost" size="sm" aria-label="Redo" disabled={!undo.redo || session?.engine.readOnly} onClick={() => session?.engine.redo()}>
                <Ico icon={Redo2} />
              </Button>
            </Tip>
            <Popover
              label="Database info"
              align="end"
              trigger={
                <Button variant="ghost" size="sm" aria-label="Database info">
                  <Ico icon={Info} />
                </Button>
              }
            >
              <StatsList st={st} inPop />
              <label className="viewp-row small" style={{ marginTop: 8 }}>
                <input type="checkbox" checked={statsOn} onChange={e => setStats(e.target.checked)} /> Always show on the page
              </label>
            </Popover>
            {moduleToolbar().map(b => (
              <span key={b.id}>{b.render({ session, dbId: id })}</span>
            ))}
            {session && <SyncChip session={session} />}
          </>
        }
      >
        <SearchBox onType={() => view !== 'list' && navigate(dbHref(id, 'list'))} />
      </AppBar>
      <div className={min ? 'shell side-min' : 'shell'}>
        <aside className="side" aria-label="Database navigation">
          <nav className="side-nav">
            {NAV.filter(n => !(n as { hideWhenEmpty?: boolean }).hideWhenEmpty || view === n.id || (n.count?.(c) ?? 0) > 0).map(n => (
              <a key={n.id} href={dbHref(id, n.id)} className="side-link" aria-current={view === n.id ? 'page' : undefined} title={n.label} aria-label={min ? n.label : undefined}>
                <span className="side-ico" aria-hidden="true">
                  {viewIcon(n.icon ?? VIEW_ICONS[n.id], n.label)}
                </span>
                <span className="side-label">{n.label}</span>
                {n.count && <span className="side-count">{n.count(c).toLocaleString()}</span>}
              </a>
            ))}
          </nav>
          {session &&
            moduleSideSections().map(sec => (
              <div key={sec.id} className="side-sec">
                {sec.render({ session, dbId: id })}
              </div>
            ))}
        </aside>

        <div className="main">

          {entry?.shared && !fullDrive && (
            <div className="banner banner-warn" role="alert">
              Shared database: allow full Drive access to see everyone’s changes.
              <Button size="sm" onClick={() => void askFull().then(ok => (ok ? session?.pull({ deep: true }) : undefined))}>
                Allow…
              </Button>
            </div>
          )}
          {session?.viewOnly && session.state.kind !== 'readonly' && (
            <div className="banner banner-info" role="status">
              View only: shared with you as a viewer.
            </div>
          )}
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

          {statsOn && <StatsList st={st} />}

          <main className="content" data-testid="view" id="content" tabIndex={-1}>
            {!session ? (
              <p className="muted">Opening…</p>
            ) : modView ? (
              <modView.component session={session} dbId={id} />
            ) : view === 'layout' ? (
              <div className="settings">
                <h1 className="page-h1">Layout</h1>
                <p className="page-lead">How this database's pages look. Saved with the database, so everyone sharing it sees the same.</p>
                {moduleLayout().map(S => (
                  <S.component key={S.id} session={session} dbId={id} />
                ))}
              </div>
            ) : view === 'settings' ? (
              entry && (
                <div className="settings">
                  <h1 className="page-h1">Database settings</h1>
                  <p className="page-lead">
                    How this database works. Its look is in <a href={dbHref(id, 'layout')}>Layout</a>; app-wide options in <a href="#/settings">App settings</a>.
                  </p>
                  {moduleSettings().map(S => (
                    <S.component key={S.id} session={session} dbId={id} />
                  ))}
                  <DbSettings entry={entry} session={session} />
                </div>
              )
            ) : (
              <div className="coming">
                <h2>{NAV.find(n => n.id === view)?.label ?? 'View'}</h2>
                <p>{COMING[view]?.text ?? 'Not found.'}</p>
                {COMING[view] && <span className="coming-tag">Phase {COMING[view].phase}</span>}
              </div>
            )}
          </main>
        </div>
        {session && editorOpen && (
          <Suspense fallback={null}>
            <Editor session={session} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** The database's numbers: the optional bar, and the ⓘ pop-up in the top bar. */
function StatsList({ st, inPop = false }: { st: ReturnType<typeof headerStats>; inPop?: boolean }) {
  return (
    <section className={inPop ? 'stats stats-pop' : 'stats'} aria-label="Stats">
      {(
        [
          [st.inList, 'in the list'],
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
  );
}

/** Rail icon of a view: an icon component, else text (first letter as the last resort). */
function viewIcon(icon: LucideIcon | string | undefined, label: string) {
  if (!icon) return label[0];
  if (typeof icon === 'string') return icon;
  return <Ico icon={icon} size={18} />;
}
