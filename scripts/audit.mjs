// Dependency security audit.
// Shipped libraries (what users download): any moderate, high or critical advisory fails the check.
// Developer tools (never shipped): listed as a warning only, to be upgraded in their own change.
import { execSync } from 'node:child_process';

const run = args => {
  try {
    return JSON.parse(execSync(`npm audit --json ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch (e) {
    return JSON.parse(e.stdout.toString()); // npm audit exits 1 when it finds anything
  }
};
const RANK = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };
const list = r => Object.values(r.vulnerabilities ?? {}).map(v => ({ name: v.name, sev: v.severity }));

const shipped = list(run('--omit=dev'));
const shippedNames = new Set(shipped.map(v => v.name));
const dev = list(run('')).filter(v => !shippedNames.has(v.name));

const bad = shipped.filter(v => RANK[v.sev] >= RANK.moderate);
for (const v of shipped) console.log(`${RANK[v.sev] >= RANK.moderate ? 'FAIL' : 'note'} shipped  ${v.sev.padEnd(8)} ${v.name}`);
const devSerious = dev.filter(v => RANK[v.sev] >= RANK.high);
if (dev.length) console.warn(`warn dev tools: ${dev.length} advisories (${devSerious.length} high/critical): ${devSerious.map(v => v.name).join(', ')}`);
if (bad.length) {
  console.error('Security audit failed: update the shipped libraries above.');
  process.exit(1);
}
console.log(`ok   shipped libraries: no moderate+ advisories (${shipped.length} low/info)`);
