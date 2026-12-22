// Command palette: Ctrl+K (outside text boxes). Type to filter; ↑↓ Enter; Esc closes.
import * as RDialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state/app';
import { dbHref, navigate, useRoute } from '../router';
import { toPaper } from '../core/model';
import { allModules, moduleViews } from '../modules/registry';
import { useEditor } from '../modules/editor/store';
import { useAddPaper } from '../modules/add_paper/store';
import { pickPdfs } from '../modules/pdf/PdfTools';
import { ingest } from '../modules/pdf/ingest';
import { makeFetcher, makeLookup } from '../modules/add_paper/lookup';
import { useTheme } from '../theme/theme';
import { useInstall } from '../pwa/install';
import { isTextBox } from '../views/DatabaseShell';
import { useCurrent } from './current';
import './palette.css';

type Cmd = { id: string; label: string; group: string; hint?: string; run: () => void };

export function Palette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const route = useRoute();
  const { session, dbId } = useCurrent();
  const registry = useApp(s => s.registry);
  const signOut = useApp(s => s.signOut);
  const email = useApp(s => String(s.registry?.settings?.openalexEmail ?? ''));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.shiftKey) {
        const t = e.target as HTMLElement | null;
        if (isTextBox(t) && !(t instanceof HTMLInputElement && t.type === 'search')) return; // Ctrl+K = link in text boxes
        e.preventDefault();
        setQ(''); // start empty at once (typing can arrive before effects run)
        setI(0);
        setOpen(o => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open) {
      setQ('');
      setI(0);
    }
  }, [open]);

  const cmds = useMemo<Cmd[]>(() => {
    const inDb = route.name === 'db' && session && dbId;
    const out: Cmd[] = [];
    if (inDb) {
      for (const v of [...moduleViews(), { id: 'settings', label: 'Settings' }]) out.push({ id: 'view:' + v.id, group: 'Go to', label: v.label, run: () => navigate(dbHref(dbId, v.id)) });
      if (!session.engine.readOnly) {
        out.push({ id: 'add-paper', group: 'Papers', label: 'Add paper…', hint: 'DOI, arXiv, title', run: () => useAddPaper.getState().setOpen(true) });
        out.push({ id: 'add-pdfs', group: 'Papers', label: 'Add PDFs…', run: () => pickPdfs(fs => void ingest(session, fs, makeLookup(makeFetcher(email)).lookup)) });
        out.push({ id: 'undo', group: 'Edit', label: 'Undo', hint: 'Ctrl+Z', run: () => session.engine.undo() });
        out.push({ id: 'redo', group: 'Edit', label: 'Redo', hint: 'Ctrl+Shift+Z', run: () => session.engine.redo() });
      }
      out.push({ id: 'search', group: 'Papers', label: 'Search papers', hint: '/', run: () => (navigate(dbHref(dbId, 'list')), setTimeout(() => document.querySelector<HTMLInputElement>('.search-input')?.focus(), 50)) });
      out.push({ id: 'export', group: 'Database', label: 'Export / import…', run: () => navigate(dbHref(dbId, 'settings')) });
      for (const m of allModules()) for (const c of m.commands ?? []) out.push({ id: 'mod:' + c.id, group: 'Commands', label: c.label, run: () => c.run({ session, dbId }) });
    }
    for (const d of (registry?.databases ?? []).filter(x => !x.archived && x.id !== dbId)) out.push({ id: 'db:' + d.id, group: 'Databases', label: `${d.icon} ${d.name}`, run: () => navigate(dbHref(d.id)) });
    out.push({ id: 'home', group: 'Databases', label: 'All databases (Home)', run: () => navigate('#/') });
    const th = useTheme.getState();
    out.push({ id: 'theme', group: 'App', label: `Theme: ${th.mode} → ${({ system: 'light', light: 'dark', dark: 'system' } as const)[th.mode]}`, run: () => th.cycle() });
    if (useInstall.getState().prompt) out.push({ id: 'install', group: 'App', label: 'Install app', run: () => void useInstall.getState().install() });
    out.push({ id: 'signout', group: 'App', label: 'Sign out', run: () => void signOut() });
    return out;
  }, [route, session, dbId, registry, signOut, email]);

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (s: string) => words.every(w => s.toLowerCase().includes(w));
    const found = cmds.filter(c => hit(c.label + ' ' + c.group));
    // papers by title (2+ letters)
    if (session && q.trim().length >= 2) {
      const ps: Cmd[] = [];
      for (const [pid, d] of Object.entries(session.engine.collections.papers ?? {})) {
        const t = String(d.title ?? '');
        if (hit(t)) ps.push({ id: 'paper:' + pid, group: 'Open paper', label: t, hint: toPaper(pid, d).date.slice(0, 4), run: () => useEditor.getState().open(pid, 'n') });
        if (ps.length >= 8) break;
      }
      found.push(...ps);
    }
    return found;
  }, [cmds, q, session]);

  useEffect(() => setI(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [i]);
  const runAt = (k: number) => {
    const c = list[k];
    if (!c) return;
    setOpen(false);
    setQ('');
    setI(0);
    setTimeout(c.run, 0);
  };

  return (
    <RDialog.Root
      open={open}
      onOpenChange={o => {
        if (!o) {
          setQ('');
          setI(0);
        }
        setOpen(o);
      }}
    >
      <RDialog.Portal>
        <RDialog.Overlay className="dlg-overlay" />
        <RDialog.Content className="pal" aria-describedby={undefined} data-testid="palette">
          <RDialog.Title className="sr-only">Command palette</RDialog.Title>
          <input
            className="pal-in"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            aria-activedescendant={list[i] ? 'pal-' + i : undefined}
            aria-label="Type a command or a paper title"
            placeholder="Type a command or a paper title…"
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              const move = { ArrowDown: 1, ArrowUp: -1 }[e.key as 'ArrowDown' | 'ArrowUp'];
              if (move) {
                e.preventDefault();
                setI(x => Math.max(0, Math.min(list.length - 1, x + move)));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runAt(i);
              }
            }}
          />
          <ul className="pal-list" id="pal-list" role="listbox" ref={listRef} aria-label="Commands">
            {list.map((c, k) => (
              <li key={c.id} id={'pal-' + k} role="option" aria-selected={k === i} className="pal-item" onMouseMove={() => setI(k)} onClick={() => runAt(k)}>
                <span className="pal-group">{c.group}</span>
                <span className="pal-label">{c.label}</span>
                {c.hint && <kbd>{c.hint}</kbd>}
              </li>
            ))}
            {!list.length && <li className="pal-none muted">No matches</li>}
          </ul>
          <div className="pal-foot muted small">↑↓ choose · Enter run · Esc close · Ctrl+K anywhere</div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
