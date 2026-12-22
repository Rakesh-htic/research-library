// App size budget: fails the check if the built app grows past these limits (gzipped KB, what users download).
// First load = the files index.html loads; total = every JS/CSS file (PDF reader and maths load later, on demand).
// Raise a limit only on purpose, in the same commit as the feature that needs it.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = { firstLoad: 560, total: 1900 };
const dir = process.argv[2] ?? 'dist';
const kb = f => gzipSync(readFileSync(`${dir}/${f}`)).length / 1024;
const first = [...readFileSync(`${dir}/index.html`, 'utf8').matchAll(/(?:src|href)="[^"]*?(assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1]);
const all = readdirSync(`${dir}/assets`).filter(f => /\.(js|mjs|css)$/.test(f)).map(f => `assets/${f}`);
const firstLoad = first.reduce((s, f) => s + kb(f), 0);
const total = all.reduce((s, f) => s + kb(f), 0);
let ok = true;
for (const [name, v] of [['firstLoad', firstLoad], ['total', total]]) {
  const max = BUDGET_KB[name];
  const pass = v <= max;
  ok &&= pass;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name.padEnd(9)} ${v.toFixed(0).padStart(5)} KB  (budget ${max} KB)`);
}
if (!ok) {
  console.error('App size budget exceeded. Make the new code load on demand, or raise the budget on purpose.');
  process.exit(1);
}
