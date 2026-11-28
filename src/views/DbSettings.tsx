import { useState } from 'react';
import type { DbEntry } from '../core/schemas';
import type { DbSession } from '../core/sync';
import { useApp } from '../state/app';
import { APP_VERSION, BUILD_DATE } from '../config';
import { versionLabel } from '../core/version';
import { Button } from '../ui/ui';
import { DB_ICONS, DeleteDialog } from './Home';
import { useInstall } from '../pwa/install';
import { PRESETS, useTheme } from '../theme/theme';

export function DbSettings({ entry, session }: { entry: DbEntry; session: DbSession }) {
  const library = useApp(s => s.library);
  const signOut = useApp(s => s.signOut);
  const profile = useApp(s => s.profile);
  const [name, setName] = useState(entry.name);
  const [msg, setMsg] = useState('');
  const [del, setDel] = useState(false);
  const theme = useTheme();
  const installPrompt = useInstall(s => !!s.prompt);
  const install = useInstall(s => s.install);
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
          <div className="swatches" role="radiogroup" aria-label="Colour">
            {Array.from({ length: 8 }, (_, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={entry.color === i}
                aria-label={`Colour ${i + 1}`}
                className="swatch"
                style={{ background: `var(--tag-${i}-fg)` }}
                onClick={() => void library?.setAppearance(entry.id, { color: i })}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <span>Icon</span>
          <div className="swatches" role="radiogroup" aria-label="Icon">
            {DB_ICONS.map(ic => (
              <button key={ic} type="button" role="radio" aria-checked={entry.icon === ic} className="icon-pick" onClick={() => void library?.setAppearance(entry.id, { icon: ic })}>
                {ic}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">More settings (PDF names, rows per page, OpenAlex email, cache size, theme, export/import) arrive with their phases.</p>
      </section>

      <section className="set-card">
        <h2>Sync</h2>
        <p className="muted small">
          {session.pending} change{session.pending === 1 ? '' : 's'} waiting · saves 2 s after your last change and when you leave the tab.
        </p>
        <Button onClick={() => void session.flush()}>Save now</Button>
      </section>

      <section className="set-card">
        <h2>Look (this device)</h2>
        <div className="set-row">
          <div className="seg" role="radiogroup" aria-label="Theme">
            {(['system', 'light', 'dark'] as const).map(m => (
              <button key={m} type="button" role="radio" aria-checked={theme.mode === m} onClick={() => theme.setMode(m)}>
                {m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          <label className="field" style={{ margin: 0 }}>
            <span>Preset</span>
            <select className="select" aria-label="Colour preset" value={theme.preset} onChange={e => theme.setPreset(e.target.value)}>
              {PRESETS.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="set-card">
        <h2>App</h2>
        <p className="small">
          Version <b data-testid="app-version">{versionLabel(APP_VERSION, BUILD_DATE)}</b>
        </p>
        <p className="small muted">Signed in as {profile?.email}</p>
        <div className="set-row">
          {installPrompt && <Button onClick={() => void install()}>Install app</Button>}
          <Button onClick={() => void signOut()}>Sign out</Button>
          <Button variant="danger" onClick={() => setDel(true)}>
            Delete database…
          </Button>
        </div>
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
