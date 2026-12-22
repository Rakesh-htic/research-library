// App settings (2.9): options for the whole app on this device / account. Per-project things live in each
// project's Layout (how it looks) and Settings (name, sharing, PDFs, import / export).
import { APP_VERSION, BUILD_DATE } from '../config';
import { versionLabel } from '../core/version';
import { useInstall } from '../pwa/install';
import { useApp } from '../state/app';
import { PRESETS, useTheme } from '../theme/theme';
import { Button } from '../ui/ui';
import { AppBar } from './AppBar';
import './home.css';

export function AppSettings() {
  const theme = useTheme();
  const profile = useApp(s => s.profile);
  const signOut = useApp(s => s.signOut);
  const installPrompt = useInstall(s => !!s.prompt);
  const install = useInstall(s => s.install);
  return (
    <div className="home">
      <AppBar crumbs={[{ label: 'App settings' }]} />
      <main className="home-main settings" id="content" tabIndex={-1}>
        <h1 className="page-h1">App settings</h1>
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
          </div>
        </section>
      </main>
    </div>
  );
}
