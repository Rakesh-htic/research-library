// @vitest-environment node
// Optional LOCAL check of the desktop importer on a real library folder (never committed):
//   RL_REAL_FOLDER="/path/to/interaction-window" npx vitest run tests/unit/real-import.test.ts
// Prints counts only. Skipped in CI.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Engine } from '../../src/core/engine';
import { headerStats } from '../../src/core/stats';
import { planMerge, bundleCounts } from '../../src/io/merge';
import { detectFormat, IMPORTERS } from '../../src/importers';
import type { ImportFile } from '../../src/io/types';

const root = process.env.RL_REAL_FOLDER;

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules') continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe.skipIf(!root)('real desktop library (local only)', () => {
  it('imports with the expected counts', async () => {
    const base = root!.replace(/\/$/, '').split('/').pop()!;
    const files: ImportFile[] = walk(root!)
      .filter(p => /library\.json$|events\.jsonl$|\.pdf$/.test(p))
      .map(p => {
        const blob = new Blob([readFileSync(p)]);
        return { path: base + '/' + relative(root!, p), name: p.split('/').pop()!, size: blob.size, blob };
      });
    const det = await detectFormat(files);
    const imp = IMPORTERS.find(i => i.id === 'research-library-1')!;
    const warnings: string[] = [];
    const { bundle, blobs } = await imp.parse(files, { warn: w => warnings.push(w) });
    const e = new Engine();
    const plan = planMerge(e.collections, bundle);
    e.apply(plan.ops, { by: 'import', label: 'Import' });
    const papers = Object.values(e.collections.papers ?? {});
    const report = {
      detected: det[0]?.importer.id,
      bundle: bundleCounts(bundle),
      base: papers.filter(p => p.origin === 'seed').length,
      added: papers.filter(p => p.origin !== 'seed').length,
      header: headerStats(e.collections),
      plan: plan.stats,
      pdfBytes: [...(blobs?.values() ?? [])].reduce((a, b) => a + b.size, 0),
      warnings,
    };
    console.log('REAL_IMPORT ' + JSON.stringify(report, null, 1));
    expect(det[0]?.importer.id).toBe('research-library-1');
  });
});
