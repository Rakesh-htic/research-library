// Full backup: rl-interchange JSON, or a .zip with bundle.json + pdfs/ (PDFs downloaded from Drive).
import { strToU8, zipSync } from 'fflate';
import type { Collections } from '../../core/schemas';
import { APP_VERSION } from '../../config';
import { INTERCHANGE_SCHEMA, INTERCHANGE_VERSION, type Exporter, type InterchangeBundle } from '../../io/types';

export function makeBundle(c: Collections, name: string, pids?: string[]): InterchangeBundle {
  const keep = pids ? new Set(pids) : null;
  const cols: Collections = {};
  const PER_PAPER = new Set(['papers', 'excluded', 'papertags', 'notes', 'colvals', 'files']);
  for (const [col, docs] of Object.entries(c)) {
    if (col === 'conflicts') continue;
    cols[col] = {};
    for (const [id, d] of Object.entries(docs)) {
      if (keep && PER_PAPER.has(col) && !keep.has(id)) continue;
      if (keep && col === 'annotations' && !keep.has(String(d.pid))) continue;
      cols[col]![id] = d;
    }
  }
  const files = Object.entries(cols.files ?? {}).map(([pid, f]) => ({ pid, name: String(f.path).split('/').pop()!, sha256: String(f.sha256 ?? ''), size: Number(f.size) || 0, ref: 'pdfs/' + String(f.path).split('/').pop() }));
  delete cols.files; // re-created on import when the PDFs are uploaded
  return { schema: INTERCHANGE_SCHEMA, version: INTERCHANGE_VERSION, exportedAt: new Date().toISOString(), app: 'research-library-web@' + APP_VERSION, database: { name, settings: (c.settings?.db as Record<string, unknown>) ?? {} }, collections: cols, files };
}

const day = () => new Date().toISOString().slice(0, 10);
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'database';

export const exporter: Exporter = {
  id: 'rl-interchange',
  label: 'Full backup (rl-interchange)',
  version: 1,
  scopes: ['database', 'filter'],
  async run(c, ctx) {
    const b = makeBundle(c, ctx.name, ctx.pids);
    if (ctx.withHistory && ctx.history) b.history = await ctx.history();
    if (!ctx.withPdfs) return { filename: `${safe(ctx.name)}-${day()}.rl.json`, blob: new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }) };
    const entries: Record<string, Uint8Array> = { 'bundle.json': strToU8(JSON.stringify(b, null, 1)) };
    for (const f of b.files) {
      const id = String(c.files?.[f.pid]?.driveId ?? '');
      if (!id || !ctx.download) continue;
      entries[f.ref] = new Uint8Array(await (await ctx.download(id)).arrayBuffer());
    }
    return { filename: `${safe(ctx.name)}-${day()}.rl.zip`, blob: new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }) };
  },
};
