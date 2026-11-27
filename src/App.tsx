import './App.css';
import { APP_VERSION, BUILD_DATE } from './config';
import { versionLabel } from './core/version';

// Phase 0 placeholder. Phase 1 replaces this with the landing page (Sign in with Google) and Home.
export function App() {
  return (
    <main className="hello">
      <div className="hello-card">
        <h1>Research Library</h1>
        <p>Your paper databases, saved in Google Drive.</p>
        <button type="button" className="hello-btn" disabled aria-disabled="true">
          Sign in with Google · coming soon
        </button>
        <div className="hello-swatches" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} style={{ background: `var(--tag-${i}-fg)` }} />
          ))}
        </div>
        <div className="hello-meta" data-testid="version">
          Version {versionLabel(APP_VERSION, BUILD_DATE)}
        </div>
      </div>
    </main>
  );
}
