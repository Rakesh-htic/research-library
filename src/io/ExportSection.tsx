// Settings → Import / export: export the whole database or the current filter in any format.
import { useState } from 'react';
import { Button } from '../ui/ui';
import { EXPORTERS } from '../exporters';
import { useList } from '../modules/list/store';
import { actsOf } from '../modules/history/history';
import type { ViewProps } from '../modules/types';
import { useApp } from '../state/app';
import type { ImportedEvent } from './types';
import { ImportWizard } from './ImportWizard';
import { canSaveFolder, pickFolder, writeFolder } from './saveFolder';

export function ImportExportSection({ session, dbId }: ViewProps) {
  const name = useApp(s => s.registry?.databases.find(d => d.id === dbId)?.name ?? 'database');
  const shown = useList(s => s.shown);
  const [fmt, setFmt] = useState(EXPORTERS[0]!.id);
  const [scope, setScope] = useState<'database' | 'filter'>('database');
  const [pdfs, setPdfs] = useState(false);
  const [hist, setHist] = useState(true);
  const [busy, setBusy] = useState('');
  const [imp, setImp] = useState(false);
  const ex = EXPORTERS.find(e => e.id === fmt)!;
  const c = session.engine.collections;
  const all = Object.keys(c.papers ?? {});
  const pids = scope === 'filter' && shown.length ? shown : all;
  const ctx = () => ({
    name,
    pids,
    withPdfs: pdfs,
    withHistory: hist,
    download: (id: string) => session.downloadFile(id),
    history: async () => {
      const evs = await session.loadHistory();
      return actsOf(evs).flatMap(a => a.events) as unknown as ImportedEvent[];
    },
  });
  const toFolder = async () => {
    const dir = await pickFolder().catch((e: unknown) => (setBusy(e instanceof Error ? e.message : String(e)), null));
    if (!dir || !ex.folder) return;
    setBusy('Preparing…');
    try {
      const { name: sub, files } = await ex.folder(session.engine.collections, { ...ctx(), withPdfs: true });
      await writeFolder(dir, sub, files, (d, t) => setBusy(`Writing ${d} / ${t}…`));
      setBusy(`Saved folder ${sub}/ (bundle.json, papers.csv, pdfs/).`);
    } catch (e) {
      setBusy(e instanceof Error ? e.message : String(e));
    }
  };
  const run = async () => {
    setBusy('Preparing…');
    try {
      const { filename, blob } = await ex.run(session.engine.collections, ctx());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setBusy(`Saved ${filename} (${(blob.size / 1024).toFixed(0)} kB).`);
    } catch (e) {
      setBusy(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="set-card">
      <h2>Import / export</h2>
      <div className="set-row">
        <label className="field" style={{ margin: 0 }}>
          <span>Export as</span>
          <select className="select" aria-label="Export format" value={fmt} onChange={e => setFmt(e.target.value)}>
            {EXPORTERS.map(e => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>Papers</span>
          <select className="select" aria-label="Which papers" value={scope} onChange={e => setScope(e.target.value as 'database' | 'filter')}>
            <option value="database">Whole database ({all.length})</option>
            <option value="filter" disabled={!shown.length}>
              Current list filter ({shown.length})
            </option>
          </select>
        </label>
      </div>
      {fmt === 'rl-interchange' && (
        <div className="set-row small">
          <label>
            <input type="checkbox" checked={pdfs} onChange={e => setPdfs(e.target.checked)} /> Include PDFs (.zip + papers.csv)
          </label>
          <label>
            <input type="checkbox" checked={hist} onChange={e => setHist(e.target.checked)} /> Include history
          </label>
        </div>
      )}
      <div className="set-row">
        <Button onClick={() => void run()}>Export</Button>
        {ex.folder && canSaveFolder() && <Button onClick={() => void toFolder()}>Save to folder…</Button>}
        <Button variant="ghost" disabled={session.engine.readOnly} onClick={() => setImp(true)}>
          Import into this database…
        </Button>
        {busy && (
          <span className="muted small" role="status">
            {busy}
          </span>
        )}
      </div>
      <ImportWizard open={imp} onOpenChange={setImp} intoDb={dbId} />
    </section>
  );
}
