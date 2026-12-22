// Privacy and secret scan (this repo is PUBLIC): fails if a tracked file holds a secret or a real email address.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const RULES = [
  ['Google client secret', /GOCSPX-[\w-]{10,}/],
  ['Google access token', /\bya29\.[\w-]{20,}/],
  ['Google API key', /\bAIza[\w-]{35}\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
];
// emails: only made-up test domains and bot addresses are allowed
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const OK_EMAIL = /@(example\.(com|org|net)|test|localhost|users\.noreply\.github\.com)$|^noreply@anthropic\.com$|^git@github\.com$/i;
const SKIP = /(^|\/)(package-lock\.json|.*\.(png|jpe?g|ico|woff2?|pdf|zip))$/;

const files = execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' }).split('\n').filter(f => f && !SKIP.test(f));
const hits = [];
for (const f of files) {
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  text.split('\n').forEach((line, i) => {
    for (const [name, re] of RULES) if (re.test(line)) hits.push(`${f}:${i + 1}  ${name}`);
    for (const m of line.match(EMAIL) ?? []) if (!OK_EMAIL.test(m) && !/\.(png|svg|js|css)$/.test(m)) hits.push(`${f}:${i + 1}  email address ${m}`);
  });
}
if (hits.length) {
  console.error('Privacy scan failed: remove these before committing (use example.com addresses in tests):\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`ok   privacy scan: ${files.length} files, no secrets or real email addresses`);
