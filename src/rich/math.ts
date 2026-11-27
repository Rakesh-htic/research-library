// Math rendering in the DOM: KaTeX first (fast, bundled). Anything KaTeX cannot render goes to
// MathJax 3 (lazy-loaded, self-hosted). If both fail, the raw $…$ text is shown (never crash).
import katex from 'katex';
import 'katex/dist/katex.min.css';
import mathjaxUrl from 'mathjax/es5/tex-svg-full.js?url';

type MJ = { tex2svgPromise(tex: string, o: { display: boolean }): Promise<HTMLElement>; startup: { promise: Promise<void> } };
declare global {
  interface Window {
    MathJax?: MJ | Record<string, unknown>;
  }
}

let mjLoad: Promise<MJ> | null = null;
export function loadMathJax(): Promise<MJ> {
  if (mjLoad) return mjLoad;
  mjLoad = new Promise<MJ>((resolve, reject) => {
    window.MathJax = {
      startup: { typeset: false },
      tex: { packages: { '[+]': ['ams', 'boldsymbol', 'color', 'cancel'] } },
      svg: { fontCache: 'global' },
    };
    const s = document.createElement('script');
    s.src = mathjaxUrl;
    s.async = true;
    s.onload = () => {
      const mj = window.MathJax as MJ;
      mj.startup.promise.then(() => resolve(mj), reject);
    };
    const fail = () => {
      mjLoad = null;
      reject(new Error('MathJax failed to load'));
    };
    s.onerror = fail;
    window.setTimeout(() => !(window.MathJax as MJ).tex2svgPromise && fail(), 20000);
    document.head.appendChild(s);
  });
  return mjLoad;
}

/** Try KaTeX; returns false when it cannot render the expression. */
export function katexInto(el: HTMLElement, tex: string, display: boolean): boolean {
  try {
    katex.render(tex, el, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
    return true;
  } catch {
    return false;
  }
}

/** Render every .math-i / .math-d inside root. */
export async function renderMath(root: HTMLElement, opts: { loader?: () => Promise<MJ> } = {}): Promise<void> {
  const nodes = root.querySelectorAll<HTMLElement>('.math-i:not([data-done]), .math-d:not([data-done])');
  const failed: { el: HTMLElement; tex: string; display: boolean }[] = [];
  nodes.forEach(el => {
    const tex = el.textContent ?? '';
    const display = el.classList.contains('math-d');
    el.dataset.done = '1';
    el.dataset.tex = tex;
    if (!katexInto(el, tex, display)) failed.push({ el, tex, display });
  });
  if (!failed.length) return;
  let mj: MJ | null = null;
  try {
    mj = await (opts.loader ?? loadMathJax)();
  } catch {
    /* offline and not cached: raw text below */
  }
  for (const f of failed) {
    try {
      if (!mj) throw new Error('no MathJax');
      const svg = await mj.tex2svgPromise(f.tex, { display: f.display });
      if (svg.querySelector('[data-mjx-error], merror')) throw new Error('TeX error');
      f.el.replaceChildren(svg);
      f.el.classList.add('math-mj');
    } catch {
      f.el.textContent = f.display ? `$$${f.tex}$$` : `$${f.tex}$`;
      f.el.classList.add('math-raw');
      f.el.title = 'Could not render this LaTeX';
    }
  }
}
