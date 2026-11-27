// Optional check against a REAL library (never committed): set RL_REAL_LIBRARY=/path/to/library.json.
// Renders every note / text value through the pipeline and every $…$ / $$…$$ through KaTeX.
// Without the variable this test is skipped (CI uses synthetic fixtures only).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mdToHtml } from '../../src/rich/markdown';
import { katexInto } from '../../src/rich/math';

const path = process.env.RL_REAL_LIBRARY;

function texts(lib: { collections: Record<string, Record<string, Record<string, unknown>>> }): string[] {
  const out: string[] = [];
  for (const n of Object.values(lib.collections.notes ?? {})) if (typeof n.text === 'string') out.push(n.text);
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  for (const cv of Object.values(lib.collections.colvals ?? {})) walk(cv.vals);
  return out;
}

describe.skipIf(!path)('real library (local only)', () => {
  it('every text renders and every formula renders with KaTeX (or is listed for MathJax)', () => {
    const lib = JSON.parse(readFileSync(path!, 'utf8'));
    const all = texts(lib);
    let formulas = 0;
    const katexFail: string[] = [];
    for (const t of all) {
      const root = document.createElement('div');
      expect(() => (root.innerHTML = mdToHtml(t))).not.toThrow();
      root.querySelectorAll<HTMLElement>('.math-i, .math-d').forEach(el => {
        formulas++;
        const tex = el.textContent ?? '';
        if (!katexInto(document.createElement('span'), tex, el.classList.contains('math-d'))) katexFail.push(tex);
      });
    }
    console.log(`texts: ${all.length}, formulas: ${formulas}, KaTeX failures (go to MathJax): ${katexFail.length}`);
    if (katexFail.length) console.log('KATEX_FAIL ' + JSON.stringify(katexFail));
    expect(all.length).toBeGreaterThan(0);
  });
});
