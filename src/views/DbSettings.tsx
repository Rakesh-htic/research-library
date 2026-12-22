import { ColorPicker } from '../ui/ColorPicker';
import { useState } from 'react';
import type { DbEntry } from '../core/schemas';
import type { DbSession } from '../core/sync';
import { useApp } from '../state/app';
import { Button } from '../ui/ui';
import { DeleteDialog } from './Home';
import { EmojiPicker } from '../ui/EmojiPicker';

export function DbSettings({ entry, session }: { entry: DbEntry; session: DbSession }) {
  const library = useApp(s => s.library);
  const [name, setName] = useState(entry.name);
  const [msg, setMsg] = useState('');
  const [del, setDel] = useState(false);
  const run = (fn: () => Promise<unknown>, ok: string) =>
    fn()
      .then(() => setMsg(ok))
      .catch(e => setMsg(e instanceof Error ? e.message : String(e)));

  return (
    <>
      <section className="set-card">
        <h2>Database</h2>
        <form
          className="set-row"
          onSubmit={e => {
            e.preventDefault();
            void run(() => library!.rename(entry.id, name), 'Renamed.');
          }}
        >
          <label className="field" style={{ flex: 1, margin: 0 }}>
            <span>Name</span>
            <input className="input" value={name} onChange={e => setName(e.target.value)} />
          </label>
          <Button type="submit" disabled={!name.trim() || name === entry.name}>
            Rename
          </Button>
        </form>
        <div className="field">
          <span>Colour</span>
          <ColorPicker label="Colour" value={entry.color} onChange={col => void library?.setAppearance(entry.id, { color: col })} />
        </div>
        <div className="field">
          <span>Icon</span>
          <EmojiPicker value={entry.icon} onChange={icon => void library?.setAppearance(entry.id, { icon })} />
        </div>
      </section>

      <section className="set-card">
        <h2>Sync</h2>
        <p className="muted small">
          {session.pending} change{session.pending === 1 ? '' : 's'} waiting · saves 2 s after your last change and when you leave the tab.
        </p>
        <Button onClick={() => void session.flush()}>Save now</Button>
      </section>

      <section className="set-card">
        <h2>Delete</h2>
        <p className="muted small">{entry.shared && !entry.shared.drive ? 'Remove this shared database from your list. The owner keeps it.' : 'Moves this database to your Google Drive trash (recoverable there for 30 days).'}</p>
        <div className="set-row">
          <Button variant="danger" onClick={() => setDel(true)}>
            {entry.shared && !entry.shared.drive ? 'Remove from my list…' : 'Delete database…'}
          </Button>
        </div>
        <p className="muted small">
          Theme, colours, version and sign out: <a href="#/settings">App settings</a>.
        </p>
      </section>
      {msg && (
        <p className="muted" role="status">
          {msg}
        </p>
      )}
      {del && <DeleteDialog entry={entry} onClose={() => setDel(false)} />}
    </>
  );
}
