// The one import wizard: 1 pick files/folder → detect format (CSV: map columns) → 2 preview counts, warnings,
// duplicates → 3 new database or merge (keep mine / take theirs / keep both) → 4 apply as ONE undoable action,
// uploading PDFs with progress.
import { useMemo, useState } from 'react';
import type { Op } from '../core/engine';
import { useApp } from '../state/app';
import { dbHref, navigate } from '../router';
import { Button, Dialog } from '../ui/ui';
import { IMPORTERS, detectFormat } from '../importers';
import { TARGETS, guessMapping, readTable } from '../importers/csv-1';
import { sha256 } from '../modules/pdf/inspect';
import { baseName, uniquePath } from '../modules/pdf/naming';
import { toPaper, paperRef } from '../core/model';
import { bundleCounts, planMerge, type Policy } from './merge';
import { fileFrom, type ImportFile, type Importer, type InterchangeBundle } from './types';
import './io.css';

type Step = 'pick' | 'map' | 'preview' | 'running' | 'done';

export function ImportWizard({ open, onOpenChange, intoDb }: { open: boolean; onOpenChange: (o: boolean) => void; intoDb?: string }) {
  const library = useApp(s => s.library);
  const registry = useApp(s => s.registry);
  const dbs = (registry?.databases ?? []).filter(d => !d.archived);
  const [step, setStep] = useState<Step>('pick');
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [options, setOptions] = useState<{ importer: Importer; confidence: number }[]>([]);
  const [imp, setImp] = useState<Importer | null>(null);
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [bundle, setBundle] = useState<InterchangeBundle | null>(null);
  const [blobs, setBlobs] = useState<Map<string, Blob>>(new Map());
  const [warnings, setWarnings] = useState<string[]>([]);
  const [dest, setDest] = useState<'new' | 'merge'>(intoDb ? 'merge' : 'new');
  const [target, setTarget] = useState(intoDb ?? '');
  const [name, setName] = useState('');
  const [policy, setPolicy] = useState<Policy>('mine');
  const [err, setErr] = useState('');
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState<{ dbId: string; text: string } | null>(null);
  const [preview, setPreview] = useState<ReturnType<typeof planMerge>['stats'] | null>(null);

  const reset = () => {
    setStep('pick');
    setFiles([]);
    setOptions([]);
    setImp(null);
    setBundle(null);
    setWarnings([]);
    setErr('');
    setProgress('');
    setResult(null);
    setPreview(null);
  };
  const close = (o: boolean) => {
    if (!o && step === 'running') return; // don't close mid-import
    if (!o) reset();
    onOpenChange(o);
  };

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setErr('');
    const fs = [...list].map(fileFrom);
    setFiles(fs);
    const det = await detectFormat(fs);
    setOptions(det);
    setImp(det[0]?.importer ?? null);
    if (!det.length) setErr('No importer recognises these files. Supported: desktop library folder, offline backup, rl-interchange, CSV/TSV, BibTeX, RIS.');
  };

  const parse = async () => {
    if (!imp) return;
    setErr('');
    if (imp.id === 'csv-1' && step === 'pick') {
      const t = await readTable(files);
      setTable(t);
      setMapping(guessMapping(t[0] ?? []));
      setStep('map');
      return;
    }
    try {
      const ws: string[] = [];
      const r = await imp.parse(files, { warn: w => ws.push(w), ...(imp.id === 'csv-1' ? { mapping } : {}) });
      setBundle(r.bundle);
      setBlobs(r.blobs ?? new Map());
      setWarnings(ws);
      setName(n => n || r.bundle.database.name);
      setStep('preview');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  // duplicates / merge preview against the chosen database
  const counts = useMemo(() => (bundle ? bundleCounts(bundle) : null), [bundle]);
  const computePreview = async () => {
    if (!bundle || !library) return;
    if (dest === 'new' || !target) return setPreview(planMerge({}, bundle, policy).stats);
    const c = await library.collectionsOf(target);
    setPreview(planMerge(c, bundle, policy).stats);
  };

  const run = async () => {
    if (!bundle || !library) return;
    setStep('running');
    setErr('');
    try {
      let dbId = target;
      if (dest === 'new') {
        setProgress('Creating the database…');
        dbId = (await library.create(name.trim() || bundle.database.name)).id;
      }
      const s = await library.acquire(dbId);
      try {
        const plan = planMerge(s.engine.collections, bundle, policy);
        // upload PDFs first, then record everything as one action
        const fileOps: Op[] = [];
        const taken = new Set(Object.values(s.engine.collections.files ?? {}).map(f => String(f.path)));
        const total = plan.pdfs.reduce((a, p) => a + (blobs.get(p.ref)?.size ?? 0), 0);
        let sent = 0;
        for (let i = 0; i < plan.pdfs.length; i++) {
          const p = plan.pdfs[i]!;
          const blob = blobs.get(p.ref);
          if (!blob) continue;
          const doc = (bundle.collections.papers?.[p.file.pid] ?? s.engine.collections.papers?.[p.pid])!;
          const paper = toPaper(p.pid, doc);
          const path = uniquePath(baseName({ date: paper.date, title: paper.title, venue: paper.venue, ref: paperRef(paper) }, String(s.engine.collections.settings?.db?.pdfPattern ?? bundle.database.settings?.pdfPattern ?? '{year}_{title}')), taken);
          taken.add(path);
          const ref = await s.uploadPdf(path.slice(5), blob, b => setProgress(`Uploading PDF ${i + 1} of ${plan.pdfs.length}: ${((sent + b) / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`));
          sent += blob.size;
          const hash = p.file.sha256 || (await sha256(await blob.arrayBuffer()));
          fileOps.push({ op: 'file', kind: 'upload', to: path, driveId: ref.fileId });
          fileOps.push({ op: 'set', col: 'files', id: p.pid, doc: { driveId: ref.fileId, path, sha256: hash, size: blob.size, orig: p.file.name, added: new Date().toISOString(), title: paper.title } });
        }
        setProgress('Saving…');
        const ops = [...plan.ops, ...fileOps];
        if (ops.length) s.engine.apply(ops, { by: 'import', label: `Import: ${imp?.label ?? 'file'}` });
        await s.flush();
        const st = plan.stats;
        setResult({
          dbId,
          text: `${st.papersNew} new papers, ${st.papersMatched} matched · ${st.tags} tags · ${st.notes} notes · ${st.columns} columns · ${st.colvals} papers with column values · ${st.excluded} not required · ${fileOps.length / 2} PDFs${st.history ? ` · ${st.history} history events` : ''}`,
        });
        setStep('done');
      } finally {
        library.release(dbId);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setStep('preview');
    }
  };

  return (
    <Dialog wide open={open} onOpenChange={close} title="Import" description="Desktop library folder, offline backup, rl-interchange, CSV / TSV, BibTeX or RIS.">
      <div className="iw" data-testid="import-wizard">
        {step === 'pick' && (
          <>
            <div className="iw-pick">
              <label className="btn btn-secondary btn-md">
                Choose files…
                <input type="file" multiple hidden aria-label="Choose files to import" onChange={e => void pick(e.target.files)} />
              </label>
              <label className="btn btn-secondary btn-md">
                Choose a folder…
                <input type="file" hidden aria-label="Choose a folder to import" {...{ webkitdirectory: '', directory: '' }} onChange={e => void pick(e.target.files)} />
              </label>
            </div>
            <p className="muted small">For your desktop library, choose its whole folder (library.json, papers/ and .history/).</p>
            {files.length > 0 && (
              <>
                <p className="small">
                  {files.length} file{files.length > 1 ? 's' : ''} · {(files.reduce((a, f) => a + f.size, 0) / 1048576).toFixed(1)} MB
                </p>
                <label className="field">
                  <span>Format</span>
                  <select className="select" aria-label="Format" value={imp?.id ?? ''} onChange={e => setImp(IMPORTERS.find(i => i.id === e.target.value) ?? null)}>
                    {!imp && <option value="">—</option>}
                    {IMPORTERS.map(i => (
                      <option key={i.id} value={i.id}>
                        {i.label}
                        {options.find(o => o.importer.id === i.id) ? ' ✓' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="dlg-foot">
                  <Button variant="primary" disabled={!imp} onClick={() => void parse()}>
                    Next
                  </Button>
                </div>
              </>
            )}
          </>
        )}

        {step === 'map' && (
          <>
            <p className="small">Map each column. Unknown columns become your own text columns; “Template › Label” headers fill templates.</p>
            <div className="iw-map">
              {(table[0] ?? []).map((h, i) => (
                <label key={h + i} className="iw-maprow">
                  <span title={table[1]?.[i] ?? ''}>
                    <b>{h || `(column ${i + 1})`}</b>
                    <small className="muted">{(table[1]?.[i] ?? '').slice(0, 40)}</small>
                  </span>
                  <select className="select" aria-label={`Map ${h}`} value={mapping[h] ?? 'ignore'} onChange={e => setMapping({ ...mapping, [h]: e.target.value })}>
                    {TARGETS.map(t => (
                      <option key={t.v} value={t.v}>
                        {t.l}
                      </option>
                    ))}
                    <option value={'col:' + h}>New column “{h}”</option>
                    {h.includes(' › ') && <option value={'tpl:' + h}>Template label “{h}”</option>}
                  </select>
                </label>
              ))}
            </div>
            <div className="dlg-foot">
              <Button variant="ghost" onClick={() => setStep('pick')}>
                Back
              </Button>
              <Button variant="primary" onClick={() => void parse()}>
                Next
              </Button>
            </div>
          </>
        )}

        {step === 'preview' && bundle && counts && (
          <>
            <dl className="iw-counts" data-testid="import-counts">
              {(
                [
                  ['Papers', counts.papers],
                  ['Not required', counts.excluded],
                  ['Tags', counts.tags],
                  ['Notes', counts.notes],
                  ['Columns', counts.columns],
                  ['With column values', counts.colvals],
                  ['Highlights', counts.annotations],
                  ['PDFs', counts.pdfs],
                  ['History events', counts.history],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {warnings.length > 0 && (
              <ul className="iw-warn">
                {warnings.slice(0, 8).map(w => (
                  <li key={w}>{w}</li>
                ))}
                {warnings.length > 8 && <li>… {warnings.length - 8} more</li>}
              </ul>
            )}
            <fieldset className="radio-list" style={{ border: 0, padding: 0, margin: 'var(--space-3) 0 0' }}>
              <label className="radio">
                <input type="radio" name="dest" checked={dest === 'new'} onChange={() => (setDest('new'), setPreview(null))} />
                <span>
                  <b>New database</b>
                  {dest === 'new' && <input className="input" aria-label="New database name" value={name} onChange={e => setName(e.target.value)} />}
                </span>
              </label>
              <label className="radio">
                <input type="radio" name="dest" checked={dest === 'merge'} disabled={!dbs.length} onChange={() => (setDest('merge'), setTarget(t => t || dbs[0]?.id || ''), setPreview(null))} />
                <span>
                  <b>Merge into…</b>
                  <small>Same paper = same id, DOI, arXiv, OpenAlex id or title. Tags and columns match by name.</small>
                  {dest === 'merge' && (
                    <>
                      <select className="select" aria-label="Merge into database" value={target} onChange={e => (setTarget(e.target.value), setPreview(null))}>
                        {dbs.map(d => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <span className="iw-policy" role="radiogroup" aria-label="On conflict">
                        {(
                          [
                            ['mine', 'Keep mine'],
                            ['theirs', 'Take theirs'],
                            ['both', 'Keep both (append notes)'],
                          ] as const
                        ).map(([v, l]) => (
                          <label key={v}>
                            <input type="radio" name="policy" checked={policy === v} onChange={() => (setPolicy(v), setPreview(null))} /> {l}
                          </label>
                        ))}
                      </span>
                    </>
                  )}
                </span>
              </label>
            </fieldset>
            {preview ? (
              <p className="note" data-testid="import-preview">
                {preview.papersNew} new papers, {preview.papersMatched} already there (duplicates) · {preview.pdfs} PDFs to upload{preview.pdfsSkipped ? `, ${preview.pdfsSkipped} skipped (already there)` : ''}
              </p>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => void computePreview()}>
                Check duplicates
              </Button>
            )}
            {err && <p className="form-error">{err}</p>}
            <div className="dlg-foot">
              <Button variant="ghost" onClick={reset}>
                Start over
              </Button>
              <Button variant="primary" disabled={dest === 'merge' && !target} onClick={() => void run()}>
                Import
              </Button>
            </div>
          </>
        )}

        {step === 'running' && (
          <p className="note" role="status">
            {progress || 'Importing…'}
          </p>
        )}

        {step === 'done' && result && (
          <>
            <p role="status" data-testid="import-result">
              <b>Imported.</b> {result.text}
            </p>
            <p className="muted small">One undoable action: History → Revert, or Ctrl+Z in the database.</p>
            <div className="dlg-foot">
              <Button
                variant="primary"
                onClick={() => {
                  const id = result.dbId;
                  close(false);
                  navigate(dbHref(id));
                }}
              >
                Open database
              </Button>
            </div>
          </>
        )}
        {err && step !== 'preview' && <p className="form-error">{err}</p>}
      </div>
    </Dialog>
  );
}
