import { useState } from 'react';
import type { DbSession } from '../../core/sync';
import { useApp } from '../../state/app';
import { dbHref, navigate } from '../../router';
import { Button, Dialog } from '../../ui/ui';
import { findDups, selectionBundle, transfer, type Decision, type Dup, type TransferResult } from './transfer';

type Step = 'pick' | 'dups' | 'running' | 'done';

/** Copy / Move the selected papers to a new or existing database. */
export function TransferDialog(props: { open: boolean; onOpenChange: (o: boolean) => void; mode: 'copy' | 'move'; session: DbSession; dbId: string; pids: string[]; onDone: () => void }) {
  const library = useApp(s => s.library);
  const registry = useApp(s => s.registry);
  const srcName = registry?.databases.find(d => d.id === props.dbId)?.name ?? 'database';
  const others = (registry?.databases ?? []).filter(d => !d.archived && d.id !== props.dbId);
  const [dest, setDest] = useState<'existing' | 'new'>(others.length ? 'existing' : 'new');
  const [target, setTarget] = useState(others[0]?.id ?? '');
  const [name, setName] = useState('');
  const [step, setStep] = useState<Step>('pick');
  const [dups, setDups] = useState<Dup[]>([]);
  const [dec, setDec] = useState<Record<string, Decision>>({});
  const [progress, setProgress] = useState('');
  const [err, setErr] = useState('');
  const [result, setResult] = useState<(TransferResult & { dbId: string; name: string }) | null>(null);
  const n = props.pids.length;
  const Verb = props.mode === 'move' ? 'Move' : 'Copy';
  const targetName = dest === 'new' ? name.trim() : (others.find(d => d.id === target)?.name ?? '');

  const reset = () => {
    setStep('pick');
    setDups([]);
    setDec({});
    setErr('');
    setResult(null);
    setProgress('');
  };
  const close = (o: boolean) => {
    if (step === 'running') return;
    if (!o) reset();
    props.onOpenChange(o);
  };

  const next = async () => {
    if (!library) return;
    setErr('');
    if (dest === 'new') return run({});
    const s = await library.acquire(target);
    try {
      const d = findDups(s.engine.collections, selectionBundle(props.session.engine.collections, srcName, props.pids));
      if (!d.length) return run({});
      setDups(d);
      setDec(Object.fromEntries(d.map(x => [x.pid, 'keep' as Decision])));
      setStep('dups');
    } finally {
      library.release(target);
    }
  };

  const run = async (decisions: Record<string, Decision>) => {
    if (!library) return;
    setStep('running');
    try {
      let id = target;
      if (dest === 'new') {
        setProgress('Creating the database…');
        id = (await library.create(name.trim())).id;
      }
      const s = await library.acquire(id);
      try {
        const r = await transfer({ src: props.session, srcName, target: s, targetName, pids: props.pids, decisions, mode: props.mode, progress: setProgress });
        setResult({ ...r, dbId: id, name: targetName });
        setStep('done');
        props.onDone();
      } finally {
        library.release(id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setStep(dups.length ? 'dups' : 'pick');
    }
  };

  const setAll = (d: Decision) => setDec(Object.fromEntries(dups.map(x => [x.pid, d])));
  const footer =
    step === 'pick' ? (
      <Button variant="primary" disabled={dest === 'new' ? !name.trim() : !target} onClick={() => void next()}>
        Next
      </Button>
    ) : step === 'dups' ? (
      <>
        <Button variant="ghost" onClick={() => setStep('pick')}>
          Back
        </Button>
        <Button variant="primary" onClick={() => void run(dec)}>
          {Verb} {n} papers
        </Button>
      </>
    ) : step === 'done' && result ? (
      <>
        <Button variant="ghost" onClick={() => close(false)}>
          Close
        </Button>
        <Button variant="primary" onClick={() => (close(false), navigate(dbHref(result.dbId)))}>
          Open “{result.name}”
        </Button>
      </>
    ) : null;

  return (
    <Dialog open={props.open} onOpenChange={close} title={`${Verb} ${n} paper${n > 1 ? 's' : ''} to…`} description="Notes, tags, column values, highlights and PDFs go along." footer={footer}>
      {step === 'pick' && (
        <div className="xfer">
          <label className="radio">
            <input type="radio" name="xfer-dest" checked={dest === 'existing'} disabled={!others.length} onChange={() => setDest('existing')} /> An existing database
          </label>
          {dest === 'existing' && (
            <select className="select" aria-label="Target database" value={target} onChange={e => setTarget(e.target.value)}>
              {others.map(d => (
                <option key={d.id} value={d.id}>
                  {d.icon} {d.name}
                </option>
              ))}
            </select>
          )}
          <label className="radio">
            <input type="radio" name="xfer-dest" checked={dest === 'new'} onChange={() => setDest('new')} /> A new database
          </label>
          {dest === 'new' && <input className="input" aria-label="New database name" placeholder="Name" value={name} onChange={e => setName(e.target.value)} />}
          {props.mode === 'move' && <p className="muted small">Move: the papers leave this database (to its Trash; Undo brings them back).</p>}
        </div>
      )}
      {step === 'dups' && (
        <div className="xfer" data-testid="xfer-dups">
          <p>
            <b>{dups.length}</b> of these {dups.length > 1 ? 'are' : 'is'} already in “{targetName}”. The rest go in as they are.
          </p>
          <div className="set-row small">
            <span>All:</span>
            <Button size="sm" variant="ghost" onClick={() => setAll('replace')}>
              Replace
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAll('keep')}>
              Keep the old ones
            </Button>
          </div>
          <ul className="xfer-dups">
            {dups.map(d => (
              <li key={d.pid}>
                <span className="xfer-t">{d.title}</span>
                <label>
                  <input type="radio" name={'d-' + d.pid} checked={dec[d.pid] === 'replace'} onChange={() => setDec({ ...dec, [d.pid]: 'replace' })} /> Replace
                </label>
                <label>
                  <input type="radio" name={'d-' + d.pid} checked={dec[d.pid] !== 'replace'} onChange={() => setDec({ ...dec, [d.pid]: 'keep' })} /> Keep old
                </label>
              </li>
            ))}
          </ul>
          <p className="muted small">Replace: the old one (with its notes and PDF) goes to that database’s Trash.{props.mode === 'move' ? ' Kept papers still leave this database.' : ''}</p>
        </div>
      )}
      {step === 'running' && (
        <p role="status" className="muted">
          {progress || 'Working…'}
        </p>
      )}
      {step === 'done' && result && (
        <p role="status" data-testid="xfer-result">
          {props.mode === 'move' ? 'Moved' : 'Copied'} {result.sent} to “{result.name}”{result.replaced ? `, ${result.replaced} replaced` : ''}
          {result.kept ? `, ${result.kept} kept as they were` : ''}
          {result.pdfs ? ` · ${result.pdfs} PDF${result.pdfs > 1 ? 's' : ''}` : ''}.{props.mode === 'move' ? ' Undo here brings them back.' : ''}
        </p>
      )}
      {err && <p className="form-error">{err}</p>}
    </Dialog>
  );
}
