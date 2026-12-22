import { dotColor } from '../ui/colors';
import { EmojiPicker } from '../ui/EmojiPicker';
import { useEffect, useState } from 'react';
import { moduleHomeSections } from '../modules/registry';
import { Ico, Users } from '../ui/icons';
import type { SharedDrive } from '../storage/types';
import { useApp } from '../state/app';
import type { DbEntry } from '../core/schemas';
import type { StartingPoint } from '../state/library';
import { dbHref, lastView, navigate } from '../router';
import { Button, Dialog, Menu, ago } from '../ui/ui';
import { Suspense, lazy } from 'react';

const ImportWizard = lazy(() => import('../io/ImportWizard').then(m => ({ default: m.ImportWizard })));
import { useInstall } from '../pwa/install';
import './home.css';


export function Home() {
  const registry = useApp(s => s.registry);
  const profile = useApp(s => s.profile);
  const signOut = useApp(s => s.signOut);
  const [newOpen, setNewOpen] = useState(false);
  const [rename, setRename] = useState<DbEntry | null>(null);
  const [del, setDel] = useState<DbEntry | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const library = useApp(s => s.library);
  const [msg, setMsg] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const installable = useInstall(s => !!s.prompt);

  const dbs = registry?.databases ?? [];
  const active = dbs.filter(d => !d.archived).sort((a, b) => (b.lastOpened ?? b.created).localeCompare(a.lastOpened ?? a.created));
  const archived = dbs.filter(d => d.archived);

  const run = (fn: () => Promise<unknown>) => {
    setMsg('');
    fn().catch(e => setMsg(e instanceof Error ? e.message : String(e)));
  };

  const card = (d: DbEntry) => (
    <li key={d.id} className="db-card" style={{ ['--card-accent' as string]: dotColor(d.color) }}>
      <a className="db-card-main" href={dbHref(d.id, lastView(d.id))} onClick={e => (e.preventDefault(), navigate(dbHref(d.id, lastView(d.id))))}>
        <span className="db-icon" aria-hidden="true">
          {d.icon}
        </span>
        <span className="db-name">{d.name}</span>
        <span className="db-stats">
          {d.stats.papers.toLocaleString()} papers · {d.stats.notes.toLocaleString()} notes
        </span>
        <span className="db-opened">Opened {ago(d.lastOpened)}</span>
        {d.shared && (
          <span className="db-shared">
            <Ico icon={Users} size={12} /> {d.shared.drive ? 'Shared Drive' : `Shared by ${d.shared.owner.split('@')[0]}`}
          </span>
        )}
      </a>
      <Menu
        label={`Actions for ${d.name}`}
        trigger={
          <button type="button" className="db-more" aria-label={`Actions for ${d.name}`}>
            ⋯
          </button>
        }
        items={[
          { label: 'Open', onSelect: () => navigate(dbHref(d.id, lastView(d.id))) },
          { label: 'Rename…', onSelect: () => setRename(d) },
          { label: 'Duplicate', onSelect: () => run(async () => library && (await library.duplicate(d.id), setMsg(`Duplicated “${d.name}”.`))) },
          { label: d.archived ? 'Unarchive' : 'Archive', onSelect: () => run(async () => library?.setArchived(d.id, !d.archived)) },
          'sep',
          { label: d.shared && !d.shared.drive ? 'Remove from my list…' : 'Delete…', danger: true, onSelect: () => setDel(d) },
        ]}
      />
    </li>
  );

  return (
    <div className="home">
      <header className="home-top">
        <div className="home-brand">
          <span aria-hidden="true">📚</span> Research Library
        </div>
        <Menu
          label="Account"
          trigger={
            <button type="button" className="avatar-btn" aria-label="Account">
              {profile?.picture ? <img src={profile.picture} alt="" referrerPolicy="no-referrer" /> : <span>{(profile?.name || '?').slice(0, 1).toUpperCase()}</span>}
            </button>
          }
          items={[
            { label: profile?.email ?? '', disabled: true, onSelect: () => undefined },
            'sep',
            ...(installable ? [{ label: 'Install app', onSelect: () => void useInstall.getState().install() }] : []),
            { label: 'Sign out', onSelect: () => void signOut() },
          ]}
        />
      </header>

      <main className="home-main">
        <div className="home-head">
          <h1>Databases</h1>
          <div className="home-actions">
            <Button onClick={() => setImportOpen(true)}>Import</Button>
            <Button variant="primary" onClick={() => setNewOpen(true)}>
              + New database
            </Button>
          </div>
        </div>
        {msg && (
          <p className="home-msg" role="status">
            {msg}
          </p>
        )}

        {!registry ? (
          <p className="muted">Loading…</p>
        ) : active.length ? (
          <ul className="db-grid">{active.map(card)}</ul>
        ) : (
          <div className="home-empty">
            <p>No databases yet.</p>
            <Button variant="primary" onClick={() => setNewOpen(true)}>
              Create your first database
            </Button>
          </div>
        )}

        {archived.length > 0 && (
          <section className="home-archived">
            <button type="button" className="linkish" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
              {showArchived ? '▾' : '▸'} Archived ({archived.length})
            </button>
            {showArchived && <ul className="db-grid">{archived.map(card)}</ul>}
          </section>
        )}
        {registry &&
          moduleHomeSections().map(S => (
            <S.component key={S.id} />
          ))}
      </main>

      <NewDatabaseDialog open={newOpen} onOpenChange={setNewOpen} />
      {importOpen && (
        <Suspense fallback={null}>
          <ImportWizard open={importOpen} onOpenChange={setImportOpen} />
        </Suspense>
      )}
      {rename && <RenameDialog entry={rename} onClose={() => setRename(null)} />}
      {del && <DeleteDialog entry={del} onClose={() => setDel(null)} />}
    </div>
  );
}

export function NewDatabaseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const library = useApp(s => s.library);
  const registry = useApp(s => s.registry);
  const others = (registry?.databases ?? []).filter(d => !d.archived);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📚');
  const [kind, setKind] = useState<StartingPoint['kind']>('empty');
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const src = from || others[0]?.id || '';
  // 2.6: with full Drive access, a database can live in a Shared Drive
  const full = useApp(s => s.fullDrive);
  const [drives, setDrives] = useState<SharedDrive[]>([]);
  const [where, setWhere] = useState('');
  useEffect(() => {
    if (!open || !full || !library) return;
    library.adapter
      .listSharedDrives()
      .then(setDrives)
      .catch(() => setDrives([]));
  }, [open, full, library]);

  const submit = async () => {
    if (!library) return;
    setBusy(true);
    setErr('');
    try {
      const start: StartingPoint = kind === 'empty' ? { kind } : { kind, from: src };
      const e = await library.create(name, start, { icon }, where || undefined);
      onOpenChange(false);
      setName('');
      setKind('empty');
      navigate(dbHref(e.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New database"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !name.trim() || (kind !== 'empty' && !src)} onClick={() => void submit()}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="newdb-name">
          <div className="field">
            <span>Icon</span>
            <EmojiPicker value={icon} onChange={setIcon} />
          </div>
          <label className="field" style={{ flex: 1 }}>
            <span>Name</span>
            <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Admittance control 2024–26" />
          </label>
        </div>
        {drives.length > 0 && (
          <label className="field">
            <span>Where</span>
            <select className="select" value={where} onChange={e => setWhere(e.target.value)}>
              <option value="">My Drive</option>
              {drives.map(d => (
                <option key={d.id} value={d.id}>
                  Shared Drive: {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset className="radio-list" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field" style={{ marginBottom: 'var(--space-2)' }}>
            <span>Start with</span>
          </legend>
          <label className="radio">
            <input type="radio" name="start" checked={kind === 'empty'} onChange={() => setKind('empty')} />
            <span>
              <b>Empty</b>
              <small>No papers, tags or columns.</small>
            </span>
          </label>
          <label className="radio">
            <input type="radio" name="start" checked={kind === 'structure'} disabled={!others.length} onChange={() => setKind('structure')} />
            <span>
              <b>Tags + columns from…</b>
              <small>Copies tags, columns and templates. No papers.</small>
              {kind === 'structure' && <SourcePick value={src} onChange={setFrom} options={others} />}
            </span>
          </label>
          <label className="radio">
            <input type="radio" name="start" checked={kind === 'full'} disabled={!others.length} onChange={() => setKind('full')} />
            <span>
              <b>Full copy of…</b>
              <small>Everything except PDFs (PDF copy comes with Phase 7).</small>
              {kind === 'full' && <SourcePick value={src} onChange={setFrom} options={others} />}
            </span>
          </label>
        </fieldset>
        {err && (
          <p className="form-error" role="alert">
            {err}
          </p>
        )}
      </form>
    </Dialog>
  );
}

function SourcePick({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: DbEntry[] }) {
  return (
    <select className="select" aria-label="Source database" value={value} onChange={e => onChange(e.target.value)}>
      {options.map(o => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

export function RenameDialog({ entry, onClose }: { entry: DbEntry; onClose: () => void }) {
  const library = useApp(s => s.library);
  const [name, setName] = useState(entry.name);
  const [err, setErr] = useState('');
  const submit = async () => {
    try {
      await library?.rename(entry.id, name);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog
      open
      onOpenChange={o => !o && onClose()}
      title="Rename database"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!name.trim()} onClick={() => void submit()}>
            Rename
          </Button>
        </>
      }
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span>Name</span>
          <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} />
        </label>
        {err && <p className="form-error">{err}</p>}
      </form>
    </Dialog>
  );
}

export function DeleteDialog({ entry, onClose }: { entry: DbEntry; onClose: () => void }) {
  const library = useApp(s => s.library);
  const [armed, setArmed] = useState(false);
  const [err, setErr] = useState('');
  const leave = !!entry.shared && !entry.shared.drive;
  const go = async () => {
    if (!armed) return setArmed(true);
    try {
      await library?.remove(entry.id);
      onClose();
      navigate('#/');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog
      open
      onOpenChange={o => !o && onClose()}
      title={leave ? `Remove “${entry.name}” from your list?` : `Delete “${entry.name}”?`}
      description={leave ? `It stays in ${entry.shared!.owner || 'the owner'}’s Drive. You can add it again from Shared with me.` : 'The folder moves to your Google Drive trash. You can restore it there for 30 days.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void go()}>
            {armed ? (leave ? 'Click again to remove' : 'Click again to delete') : leave ? 'Remove' : 'Delete'}
          </Button>
        </>
      }
    >
      <p className="muted" style={{ margin: 0 }}>
        {entry.stats.papers} papers · {entry.stats.notes} notes
      </p>
      {err && <p className="form-error">{err}</p>}
    </Dialog>
  );
}
