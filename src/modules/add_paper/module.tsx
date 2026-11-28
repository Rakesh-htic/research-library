import { useRef, useState } from 'react';
import { useApp } from '../../state/app';
import { Button } from '../../ui/ui';
import type { ModuleDef, ViewProps } from '../types';
import { AddPaperPanel, useLookup } from './AddPaperPanel';
import { useAddPaper } from './store';
import { fetchAbstracts, missingAbstracts } from './abstracts';
import type { DbSession } from '../../core/sync';

function AddPaperButton({ session, dbId }: { session: DbSession | null; dbId: string }) {
  const setOpen = useAddPaper(s => s.setOpen);
  if (!session) return null;
  return (
    <>
      <Button size="sm" disabled={session.engine.readOnly} onClick={() => setOpen(true)}>
        + Add paper
      </Button>
      <AddPaperPanel session={session} dbId={dbId} />
    </>
  );
}

/** Settings: OpenAlex email (polite pool) + Fetch missing abstracts. */
function LookupSettings({ session }: ViewProps) {
  const library = useApp(s => s.library);
  const saved = useApp(s => String(s.registry?.settings?.openalexEmail ?? ''));
  const [email, setEmail] = useState(saved);
  const [run, setRun] = useState<{ done: number; found: number; total: number } | null>(null);
  const stop = useRef(false);
  const L = useLookup();
  const missing = missingAbstracts(session).length;
  const start = async () => {
    const pids = missingAbstracts(session);
    stop.current = false;
    setRun({ done: 0, found: 0, total: pids.length });
    const r = await fetchAbstracts(session, pids, L.abstractFor, (done, found) => setRun({ done, found, total: pids.length }), { stop: () => stop.current });
    setRun({ ...r, total: pids.length });
    stop.current = true;
  };
  const running = run && !stop.current && run.done < run.total;
  return (
    <section className="set-card">
      <h2>Lookups</h2>
      <label className="field" style={{ maxWidth: 420 }}>
        <span>OpenAlex email (optional; faster, polite lookups)</span>
        <input className="input" type="email" placeholder="you@example.org" value={email} onChange={e => setEmail(e.target.value)} onBlur={() => email !== saved && void library?.setSetting('openalexEmail', email.trim())} />
      </label>
      <div className="set-row">
        <Button size="sm" disabled={!!running || !missing || session.engine.readOnly} onClick={() => void start()}>
          Fetch missing abstracts ({missing})
        </Button>
        {running && (
          <Button size="sm" variant="ghost" onClick={() => (stop.current = true)}>
            Stop
          </Button>
        )}
        {run && (
          <span className="muted small" role="status">
            {run.done} / {run.total} checked · {run.found} found
          </span>
        )}
      </div>
    </section>
  );
}

export const addPaperModule: ModuleDef = {
  id: 'add_paper',
  collections: ['papers'],
  toolbarButtons: [{ id: 'add-paper', order: 10, render: ctx => <AddPaperButton session={ctx.session} dbId={ctx.dbId} /> }],
  settingsSections: [{ id: 'lookups', order: 20, component: LookupSettings }],
};
