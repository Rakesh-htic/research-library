// Full backup: rl-interchange JSON, or a .zip / folder with bundle.json + papers.csv (readable) + pdfs/ (PDFs downloaded from Drive).
import { strToU8, zipSync } from 'fflate';
import { PER_PAPER_COLLECTIONS, PID_REF_COLLECTIONS, type Collections } from '../../core/schemas';
import { APP_VERSION } from '../../config';
import { INTERCHANGE_SCHEMA, INTERCHANGE_VERSION, type ExportCtx, type Exporter, type InterchangeBundle } from '../../io/types';
import { toDelimited } from '../../io/formats/csv';
import { csvRows } from '../csv';

export function makeBundle(c: Collections, name: string, pids?: string[]): InterchangeBundle {
  const keep = pids ? new Set(pids) : null;
  const cols: Collections = {};
  const PER_PAPER = new Set(['papers', ...PER_PAPER_COLLECTIONS]);
  for (const [col, docs] of Object.entries(c)) {
    if (col === 'conflicts') continue;
    cols[col] = {};
    for (const [id, d] of Object.entries(docs)) {
      if (keep && PER_PAPER.has(col) && !keep.has(id)) continue;
      if (keep && PID_REF_COLLECTIONS.includes(col) && !keep.has(String(d.pid))) continue;
      cols[col]![id] = d;
    }
  }
  const files = Object.entries(cols.files ?? {}).map(([pid, f]) => ({ pid, name: String(f.path).split('/').pop()!, sha256: String(f.sha256 ?? ''), size: Number(f.size) || 0, ref: 'pdfs/' + String(f.path).split('/').pop() }));
  delete cols.files; // re-created on import when the PDFs are uploaded
  return { schema: INTERCHANGE_SCHEMA, version: INTERCHANGE_VERSION, exportedAt: new Date().toISOString(), app: 'research-library-web@' + APP_VERSION, database: { name, settings: (c.settings?.db as Record<string, unknown>) ?? {} }, collections: cols, files };
}

const day = () => new Date().toISOString().slice(0, 10);
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'database';

/** Files of a full backup with PDFs: bundle.json, papers.csv (for reading in a spreadsheet; import ignores it), pdfs/. */
export async function bundleEntries(c: Collections, ctx: ExportCtx): Promise<Record<string, Uint8Array>> {
  const b = makeBundle(c, ctx.name, ctx.pids);
  if (ctx.withHistory && ctx.history) b.history = await ctx.history();
  const entries: Record<string, Uint8Array> = {
    'bundle.json': strToU8(JSON.stringify(b, null, 1)),
    'papers.csv': strToU8('\uFEFF' + toDelimited(csvRows(c, ctx.pids), ',')),
  };
  for (const f of b.files) {
    const id = String(c.files?.[f.pid]?.driveId ?? '');
    if (!id || !ctx.download) continue;
    entries[f.ref] = new Uint8Array(await (await ctx.download(id)).arrayBuffer());
  }
  return entries;
}

export const exporter: Exporter = {
  id: 'rl-interchange',
  label: 'Full backup (rl-interchange)',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    if (!ctx.withPdfs) {
      const b = makeBundle(c, ctx.name, ctx.pids);
      if (ctx.withHistory && ctx.history) b.history = await ctx.history();
      return { filename: `${safe(ctx.name)}-${day()}.rl.json`, blob: new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }) };
    }
    return { filename: `${safe(ctx.name)}-${day()}.rl.zip`, blob: new Blob([zipSync(await bundleEntries(c, ctx), { level: 0 })], { type: 'application/zip' }) };
  },
  async folder(c, ctx) {
    return { name: `${safe(ctx.name)}-${day()}`, files: await bundleEntries(c, ctx) };
  },
};
