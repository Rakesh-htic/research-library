import { Ico, FileText, X } from '../../ui/icons';
import * as RDialog from '@radix-ui/react-dialog';
import { useMemo, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { useApp } from '../../state/app';
import { dbHref, navigate } from '../../router';
import { Button } from '../../ui/ui';
import { useList } from '../list/store';
import { KINDS, LookupError, addCandidatesOps, blankCandidate, dupOf, makeFetcher, makeLookup, paperIndex, parse, type Candidate } from './lookup';
import { newKey, useAddPaper, type Item } from './store';
import { fetchAbstracts } from './abstracts';
import './add_paper.css';

export function useLookup() {
  const email = useApp(s => String(s.registry?.settings?.openalexEmail ?? ''));
  return useMemo(() => makeLookup(makeFetcher(email)), [email]);
}

const why = (e: unknown) =>
  e instanceof LookupError ? (e.code === 'offline' ? 'No connection: lookups need internet.' : e.message) : 'Lookup failed.';

/** Add paper: paste DOIs / arXiv IDs or links / OpenAlex W-ids / titles → look up → check → add. */
export function AddPaperPanel({ session, dbId }: { session: DbSession; dbId: string }) {
  const { open, items, setOpen, setItems } = useAddPaper();
  const L = useLookup();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [added, setAdded] = useState(0);
  const c = session.engine.collections;
  const idx = paperIndex(c);
  const upd = (key: string, f: (it: Item) => Item) => setItems(xs => xs.map(x => (x.key === key ? f(x) : x)));

  const find = async () => {
    const lines = q.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 25);
    if (!lines.length) return setMsg('Paste a DOI, arXiv ID, link or title first.');
    setBusy(true);
    setAdded(0);
    let err: unknown = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      setMsg(`Looking up ${i + 1} of ${lines.length}…`);
      const key = newKey();
      setItems(xs => [...xs, { key, q: line, c: [], sel: 0, on: true, state: 'busy' }]);
      let cs: Candidate[] = [];
      try {
        cs = await L.lookup(line);
      } catch (e) {
        err = e;
      }
      const p = parse(line);
      const weak = p?.k === 'title' && (cs[0]?.score ?? 0) < 0.5;
      const list = cs.length ? cs : [blankCandidate(line)];
      upd(key, it => ({ ...it, c: list, state: cs.length ? 'ok' : 'none', on: !dupOf(list[0]!, paperIndex(session.engine.collections)) && !weak }));
    }
    setBusy(false);
    setQ('');
    setMsg((err ? why(err) + ' ' : '') + 'Check the details, then Add selected.');
  };

  const addSelected = () => {
    const chosen = items.filter(it => it.on && it.state !== 'busy');
    const cands = chosen.map(it => it.c[it.sel]!).filter(Boolean);
    const { ops, pids, byIndex } = addCandidatesOps(session.engine.collections, cands);
    if (!ops.length) return setMsg('Nothing to add: tick a result that is not already in your list.');
    session.engine.apply(ops, { label: `Add ${pids.length} paper${pids.length > 1 ? 's' : ''}` });
    // callbacks (e.g. attach the PDF the card came from)
    chosen.forEach((it, i) => {
      const pid = byIndex[i];
      if (pid && it.after) it.after(pid);
    });
    setItems(xs => xs.filter(x => !chosen.includes(x)));
    setAdded(pids.length);
    setMsg('');
    // abstracts for the new papers that came without one
    const missing = pids.filter(pid => !session.engine.collections.papers?.[pid]?.abstract);
    if (missing.length) void fetchAbstracts(session, missing, L.abstractFor, () => undefined);
  };

  const on = items.filter(x => x.on && x.state !== 'busy').length;
  return (
    <RDialog.Root open={open} onOpenChange={setOpen}>
      <RDialog.Portal>
        <RDialog.Overlay className="ed-overlay" />
        <RDialog.Content className="ap" aria-describedby={undefined}>
          <header className="ap-head">
            <RDialog.Title asChild>
              <h2>Add paper</h2>
            </RDialog.Title>
            <RDialog.Close asChild>
              <button type="button" className="dlg-x ed-x" aria-label="Close">
                <Ico icon={X} />
              </button>
            </RDialog.Close>
          </header>
          <div className="ap-in">
            <textarea
              className="input"
              rows={4}
              autoFocus
              aria-label="DOIs, arXiv IDs or links, OpenAlex IDs or titles, one per line"
              placeholder={'One per line: DOI, arXiv ID or link, OpenAlex W-id, or a title\n10.1109/LRA.2025.1234567\narXiv:2501.01234\nEnergy tank admittance control for pHRI'}
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void find();
                }
              }}
            />
            <div className="ap-btns">
              <Button variant="primary" disabled={busy} onClick={() => void find()}>
                {busy ? 'Finding…' : 'Find'}
              </Button>
              <Button onClick={() => setItems(xs => [...xs, { key: newKey(), q: '', c: [blankCandidate(q.split('\n')[0] ?? '')], sel: 0, on: true, state: 'manual' }])}>Type it in</Button>
              <span className="muted small">Ctrl+Enter = Find · OpenAlex → Crossref → DataCite</span>
            </div>
            {(msg || added > 0) && (
              <p className="note" role="status">
                {msg}
                {added > 0 && (
                  <>
                    Added {added} paper{added > 1 ? 's' : ''}.{' '}
                    <button
                      type="button"
                      className="linkbtn"
                      onClick={() => {
                        useList.getState().clearFilters();
                        useList.getState().setQ('');
                        useList.getState().setFilters({ addedOnly: true });
                        setOpen(false);
                        navigate(dbHref(dbId, 'list'));
                      }}
                    >
                      Show added papers
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <div className="ap-res">
            {items.map(it => (
              <Card key={it.key} it={it} idx={idx} c={c} upd={f => upd(it.key, f)} remove={() => setItems(xs => xs.filter(x => x.key !== it.key))} />
            ))}
          </div>
          {items.length > 0 && (
            <footer className="ap-foot">
              <span className="muted small">
                {on} of {items.length} selected
              </span>
              <Button variant="primary" disabled={!on || session.engine.readOnly} onClick={addSelected}>
                Add selected
              </Button>
            </footer>
          )}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

function Card({ it, idx, c, upd, remove }: { it: Item; idx: ReturnType<typeof paperIndex>; c: DbSession['engine']['collections']; upd: (f: (it: Item) => Item) => void; remove: () => void }) {
  if (it.state === 'busy')
    return (
      <div className="apc busy">
        <div className="apc-h">Looking up…</div>
        <div className="apc-q">{it.q}</div>
      </div>
    );
  const cand = it.c[it.sel]!;
  const dup = dupOf(cand, idx);
  const set = (k: keyof Candidate, v: string) =>
    upd(x => ({ ...x, c: x.c.map((cc, i) => (i === x.sel ? { ...cc, [k]: v, ...(k === 'id' && /^10\.\d{4,9}\/\S+$/.test(v.trim()) ? { link: 'https://doi.org/' + v.trim().toLowerCase() } : {}) } : cc)) }));
  const f = (k: 'title' | 'date' | 'venue' | 'id', ph: string, cls = '') => <input className={`input ${cls}`} aria-label={ph} placeholder={ph} value={String(cand[k] ?? '')} onChange={e => set(k, e.target.value)} />;
  return (
    <div className={`apc${it.on ? ' on' : ''}${dup ? ' dup' : ''}`} data-testid="ap-card">
      <div className="apc-h">
        <label className="apc-add">
          <input type="checkbox" checked={it.on} onChange={e => upd(x => ({ ...x, on: e.target.checked }))} /> Add
        </label>
        <span className={`pill-src${cand.ok ? '' : ' warn'}`}>{cand.src}</span>
        {dup ? (
          <span className="apc-warn">Already in your list{c.excluded?.[dup] ? ' (in Not required)' : ''}</span>
        ) : it.state === 'none' ? (
          <span className="apc-warn">Not found. Fill it in yourself.</span>
        ) : cand.score !== undefined && cand.score < 0.5 ? (
          <span className="apc-warn">Weak title match: check it.</span>
        ) : null}
        {it.c.length > 1 && (
          <select
            className="select apc-sel"
            aria-label="Other matches"
            value={it.sel}
            onChange={e => {
              const sel = Number(e.target.value);
              upd(x => ({ ...x, sel, on: !dupOf(x.c[sel]!, idx) }));
            }}
          >
            {it.c.map((x, i) => (
              <option key={i} value={i}>
                {(x.date || '').slice(0, 4)} · {x.title.slice(0, 80)}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="mini apc-x" aria-label="Remove from results" onClick={remove}>
          <Ico icon={X} />
        </button>
      </div>
      <div className="apc-g">
        {f('title', 'Title', 'apc-title')}
        {f('date', 'Date (YYYY-MM-DD)')}
        <select className="select" aria-label="Kind" value={cand.kind} onChange={e => set('kind', e.target.value)}>
          {KINDS.map(k => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {f('venue', 'Venue')}
        {f('id', 'DOI / arXiv / ID')}
      </div>
      <div className="apc-meta">
        {cand.authors.length > 0 && <span>{cand.authors.slice(0, 8).join(', ') + (cand.authors.length > 8 ? ' …' : '')}</span>}
        {cand.link && (
          <a href={cand.link} target="_blank" rel="noopener noreferrer">
            open link
          </a>
        )}
        {it.file && (
          <span>
            <Ico icon={FileText} /> {it.file.name}
          </span>
        )}
        {it.q && <span className="apc-q">← {it.q}</span>}
      </div>
      {cand.abstract && (
        <details className="apc-abs">
          <summary>Abstract</summary>
          <p>{cand.abstract}</p>
        </details>
      )}
    </div>
  );
}
