// Rich text: a port of the desktop app's mdToHtml(). MUST stay 100 % compatible with existing notes.
//   1. pull $$…$$ and $…$ out into placeholders (\$ = literal dollar)
//   2. colours {red|…}, highlights {hl-green|…} and ==…==, underline ++…++
//   3. marked (GFM, line breaks on)
//   4. DOMPurify
//   5. put the math back as <span class="math-i">TeX</span> / <div class="math-d">TeX</div>
// Math is rendered afterwards in the DOM by renderMath() (KaTeX, MathJax fallback).
import { Marked } from 'marked';
import DOMPurify from 'dompurify';

export const TXT_COLORS = ['red', 'orange', 'green', 'blue', 'purple', 'teal', 'gray'] as const;
export const HL_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;

const marked = new Marked({ gfm: true, breaks: true, async: false });

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Colour, highlight and underline syntax → HTML (applied 3× so nesting works, like the desktop app). */
export function inlineExt(s: string): string {
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\{(red|orange|green|blue|purple|teal|gray)\|([^{}]*?)\}/g, '<span class="c-$1">$2</span>');
    s = s.replace(/\{hl-(yellow|green|blue|pink|orange)\|([^{}]*?)\}/g, '<mark class="h-$1">$2</mark>');
    // your own colours (2.3): {#rrggbb|…} and {hl-#rrggbb|…}; the colour is applied after sanitising (RichText)
    s = s.replace(/\{#([0-9a-fA-F]{6})\|([^{}]*?)\}/g, '<span class="c-own" data-c="#$1">$2</span>');
    s = s.replace(/\{hl-#([0-9a-fA-F]{6})\|([^{}]*?)\}/g, '<mark class="h-own" data-h="#$1">$2</mark>');
  }
  s = s.replace(/==([^=\n](?:[^\n]*?[^=\n])?)==/g, '<mark>$1</mark>');
  s = s.replace(/\+\+([^+\n](?:[^\n]*?[^+\n])?)\+\+/g, '<u>$1</u>');
  return s;
}

let hooked = false;
function purify(html: string): string {
  if (!hooked) {
    // links open in a new tab, safely
    DOMPurify.addHook('afterSanitizeAttributes', node => {
      if (node.tagName === 'A' && node.getAttribute('href')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
    hooked = true;
  }
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'form', 'iframe', 'object', 'embed'], FORBID_ATTR: ['style'] });
}

export function mdToHtml(src: string): string {
  const math: [0 | 1, string][] = [];
  let s = String(src ?? '').replace(/\r/g, '');
  s = s.replace(/\\\$/g, '⟦D⟧');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_m, t: string) => {
    math.push([1, t]);
    return '⟦M' + (math.length - 1) + '⟧';
  });
  s = s.replace(/\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (_m, t: string) => {
    math.push([0, t]);
    return '⟦M' + (math.length - 1) + '⟧';
  });
  s = inlineExt(s);
  let html: string;
  try {
    html = marked.parse(s) as string;
  } catch {
    html = '<p>' + esc(s).replace(/\n/g, '<br>') + '</p>';
  }
  html = purify(html);
  html = html.replace(/⟦M(\d+)⟧/g, (_m, i: string) => {
    const [d, t] = math[+i]!;
    return d ? '<div class="math-d">' + esc(t) + '</div>' : '<span class="math-i">' + esc(t) + '</span>';
  });
  return html.replace(/⟦D⟧/g, '$');
}

// ---------- cache: rendered HTML per pid::field ----------
const cache = new Map<string, { text: string; html: string }>();
const MAX = 3000;
export function mdCached(key: string, text: string): string {
  const hit = cache.get(key);
  if (hit && hit.text === text) return hit.html;
  const html = mdToHtml(text);
  cache.delete(key);
  cache.set(key, { text, html });
  if (cache.size > MAX) cache.delete(cache.keys().next().value!);
  return html;
}

/** Paint your own note colours (data-c / data-h, validated hex) inside rendered HTML; inline styles stay forbidden in the HTML itself. */
export function applyOwnColours(root: HTMLElement) {
  const ok = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : '');
  root.querySelectorAll<HTMLElement>('[data-c]').forEach(el => {
    const c = ok(el.dataset.c);
    if (c) el.style.color = `color-mix(in srgb, ${c} 78%, var(--fg))`;
  });
  root.querySelectorAll<HTMLElement>('[data-h]').forEach(el => {
    const c = ok(el.dataset.h);
    if (c) el.style.background = `color-mix(in srgb, ${c} 45%, transparent)`;
  });
}
