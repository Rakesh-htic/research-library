// @vitest-environment node
// Optional LOCAL tool: turn a desktop library folder into an import file holding only the papers
// you worked on (tags, notes, column values or a PDF). Never committed; skipped in CI.
//   RL_REAL_FOLDER="/path/to/library" RL_SUBSET_NAME="My subset" RL_SUBSET_OUT="local-import/x.rl.zip" \
//     npx vitest run tests/unit/real-subset.test.ts
import { describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { Engine } from '../../src/core/engine';
import { headerStats } from '../../src/core/stats';
import { colDefs, isEmptyVal, noteText } from '../../src/core/model';
import type { Collections } from '../../src/core/schemas';
import { planMerge, bundleCounts } from '../../src/io/merge';
import { IMPORTERS } from '../../src/importers';
import { bundleEntries } from '../../src/exporters/rl-interchange';
import type { ImportFile } from '../../src/io/types';

const root = process.env.RL_REAL_FOLDER;
const out = process.env.RL_SUBSET_OUT;
const name = process.env.RL_SUBSET_NAME ?? 'Subset';

function walk(dir: string, acc: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules') continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

/** Papers with my tags, notes, a filled column value or a PDF. */
export function workedOn(c: Collections, pdfPids: Set<string>): string[] {
  const defs = colDefs(c);
  return Object.keys(c.papers ?? {}).filter(pid => {
    const tags = (c.papertags?.[pid]?.tags as string[] | undefined) ?? [];
    const vals = (c.colvals?.[pid]?.vals as Record<string, unknown> | undefined) ?? {};
    return tags.length > 0 || noteText(c, pid).trim() !== '' || defs.some(d => d.id in vals && !isEmptyVal(d, vals[d.id])) || pdfPids.has(pid);
  });
}

describe.skipIf(!root || !out)('subset export of a real library (local only)', () => {
  it('writes an rl-interchange zip with only the papers worked on', async () => {
    const base = root!.replace(/\/$/, '').split('/').pop()!;
    const files: ImportFile[] = walk(root!)
      .filter(p => /library\.json$|\.pdf$/.test(p) && !p.includes('/.history/'))
      .map(p => {
        const blob = new Blob([readFileSync(p)]);
        return { path: base + '/' + relative(root!, p), name: p.split('/').pop()!, size: blob.size, blob };
      });
    const imp = IMPORTERS.find(i => i.id === 'research-library-1')!;
    const { bundle, blobs } = await imp.parse(files, { warn: () => {} });
    const e = new Engine();
    e.apply(planMerge(e.collections, bundle).ops, { by: 'import', label: 'Import' });
    const c: Collections = JSON.parse(JSON.stringify(e.collections));
    delete c.imported;
    // PDFs: point `files` at the blobs read from the folder (the exporter "downloads" them by ref)
    c.files = {};
    for (const f of bundle.files) c.files[f.pid] = { driveId: f.ref, path: 'pdfs/' + f.name, sha256: f.sha256, size: f.size };
    const pids = workedOn(c, new Set(Object.keys(c.files)));
    // keep only the tags these papers use
    const used = new Set(pids.flatMap(pid => (c.papertags?.[pid]?.tags as string[] | undefined) ?? []));
    c.tagdefs = Object.fromEntries(Object.entries(c.tagdefs ?? {}).filter(([id]) => used.has(id)));
    const entries = await bundleEntries(c, { name, pids, withPdfs: true, download: async ref => blobs!.get(ref)! });
    mkdirSync(dirname(out!), { recursive: true });
    writeFileSync(out!, zipSync(entries, { level: 0 }));

    // read it back like the app does
    const zipFile: ImportFile = { path: out!, name: out!.split('/').pop()!, size: 0, blob: new Blob([readFileSync(out!)]) };
    const back = await IMPORTERS.find(i => i.id === 'rl-interchange-1')!.parse([zipFile], { warn: () => {} });
    const e2 = new Engine();
    e2.apply(planMerge(e2.collections, back.bundle).ops, { by: 'import', label: 'Import' });
    const z = unzipSync(new Uint8Array(readFileSync(out!)));
    const report = {
      name: back.bundle.database.name,
      papers: pids.length,
      bundle: bundleCounts(back.bundle),
      header: headerStats(e2.collections),
      pdfs: Object.keys(z).filter(k => k.startsWith('pdfs/')).length,
      zipMB: +(readFileSync(out!).length / 1e6).toFixed(1),
    };
    console.log(JSON.stringify(report, null, 1));
    expect(Object.keys(e2.collections.papers ?? {}).length).toBe(pids.length);
  });
});
