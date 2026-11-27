import { describe, expect, it } from 'vitest';
import { inlineExt, mdCached, mdToHtml } from '../../src/rich/markdown';
import { katexInto, renderMath } from '../../src/rich/math';

const h = (s: string) => mdToHtml(s).trim();

describe('mdToHtml: Markdown', () => {
  it('bold, italic, strike, code', () => {
    const out = h('**b** *i* ~~s~~ `c`');
    expect(out).toContain('<strong>b</strong>');
    expect(out).toContain('<em>i</em>');
    expect(out).toContain('<del>s</del>');
    expect(out).toContain('<code>c</code>');
  });
  it('line breaks on (GFM breaks)', () => expect(h('a\nb')).toBe('<p>a<br>b</p>'));
  it('lists, to-do, quote, heading, link, rule', () => {
    expect(h('- a\n- b')).toContain('<ul>');
    expect(h('1. a\n2. b')).toContain('<ol>');
    expect(h('- [ ] todo\n- [x] done')).toMatch(/<input[^>]*type="checkbox"/);
    expect(h('> q')).toContain('<blockquote>');
    expect(h('## Head')).toContain('<h2');
    expect(h('[x](https://example.org)')).toContain('href="https://example.org"');
    expect(h('[x](https://example.org)')).toContain('target="_blank"');
    expect(h('a\n\n---\n\nb')).toContain('<hr>');
  });
});

describe('mdToHtml: desktop extensions', () => {
  it('++underline++', () => expect(h('++u++')).toContain('<u>u</u>'));
  it('{colour|text} for all 7 colours', () => {
    for (const c of ['red', 'orange', 'green', 'blue', 'purple', 'teal', 'gray']) expect(h(`{${c}|x}`)).toContain(`<span class="c-${c}">x</span>`);
    expect(h('{pink|x}')).toContain('{pink|x}'); // not a text colour: left as is
  });
  it('==highlight== and {hl-colour|text}', () => {
    expect(h('==text==')).toContain('<mark>text</mark>');
    for (const c of ['yellow', 'green', 'blue', 'pink', 'orange']) expect(h(`{hl-${c}|x}`)).toContain(`<mark class="h-${c}">x</mark>`);
  });
  it('nesting: colour inside highlight, bold inside colour', () => {
    expect(h('{hl-green|{red|x}}')).toContain('<mark class="h-green"><span class="c-red">x</span></mark>');
    expect(h('{blue|**b**}')).toContain('<span class="c-blue"><strong>b</strong></span>');
  });
  it('matches the desktop regexes exactly', () => {
    expect(inlineExt('a == b')).toBe('a == b');
    expect(inlineExt('x++ y')).toBe('x++ y');
    expect(inlineExt('==a==b==')).toBe('<mark>a==b</mark>'); // desktop regex behaviour, kept as is
  });
});

describe('mdToHtml: math', () => {
  it('inline and display math become placeholders (escaped TeX)', () => {
    expect(h('Law: $M\\ddot x + Kx = F_{ext}$')).toContain('<span class="math-i">M\\ddot x + Kx = F_{ext}</span>');
    const d = h('$$\n\\dot V \\le -\\alpha V\n$$');
    expect(d).toContain('<div class="math-d">\n\\dot V \\le -\\alpha V\n</div>');
  });
  it('markdown does not touch TeX (underscores, stars, <)', () => {
    expect(h('$a_1 * b_2 < c$')).toContain('<span class="math-i">a_1 * b_2 &lt; c</span>');
    expect(h('$x^*$ and $y^*$')).not.toContain('<em>');
  });
  it('\\$ is a literal dollar', () => {
    expect(h('costs \\$5 and \\$6')).toBe('<p>costs $5 and $6</p>');
  });
  it('$ with spaces inside is not math (prices)', () => expect(h('$ 5 and $ 6')).not.toContain('math-i'));
  it('colour around math works; colour inside math stays TeX', () => {
    expect(h('{red|$x$}')).toContain('<span class="c-red"><span class="math-i">x</span></span>');
    expect(h('${red|x}$')).toContain('<span class="math-i">{red|x}</span>');
  });
  it('script injection is removed', () => {
    const out = h('<img src=x onerror=alert(1)> <script>alert(1)</script> <a href="javascript:alert(1)">x</a> <iframe></iframe>');
    expect(out).not.toMatch(/onerror|<script|javascript:|<iframe/);
  });
  it('TeX that looks like HTML is escaped, not executed', () => {
    expect(h('$<img src=x onerror=alert(1)>$')).not.toContain('<img');
  });
});

describe('math rendering', () => {
  it('KaTeX renders common control-theory TeX', () => {
    for (const tex of ['M\\ddot x + D\\dot x + Kx = F_{ext}', '\\dot V = -\\tilde{x}^\\top K \\tilde{x} \\le 0', '\\mathbf{J}^\\top(q)\\,\\mathbf{F}', '\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}', '\\int_0^t e^{-\\lambda s}\\,ds']) {
      const el = document.createElement('span');
      expect(katexInto(el, tex, false)).toBe(true);
    }
  });
  it('bad TeX never throws; KaTeX reports failure', () => {
    const el = document.createElement('span');
    expect(katexInto(el, '\\frac{a', false)).toBe(false);
  });
  it('renderMath fills placeholders; broken TeX falls back to raw text', async () => {
    const root = document.createElement('div');
    root.innerHTML = mdToHtml('ok $x^2$ bad $\\frac{a$');
    // MathJax unavailable (offline) → broken TeX shows as raw text
    await renderMath(root, { loader: () => Promise.reject(new Error('offline')) });
    expect(root.querySelector('.math-i .katex')).not.toBeNull();
    expect(root.querySelector('.math-raw')?.textContent).toBe('$\\frac{a$');
  });
});

describe('cache', () => {
  it('per key, refreshed when the text changes', () => {
    const a = mdCached('W1::n', '**a**');
    expect(mdCached('W1::n', '**a**')).toBe(a);
    expect(mdCached('W1::n', '**b**')).toContain('<strong>b</strong>');
  });
});
