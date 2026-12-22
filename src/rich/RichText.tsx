import { useEffect, useRef } from 'react';
import { applyOwnColours, mdCached, mdToHtml } from './markdown';
import { renderMath } from './math';
import './rich.css';

/** Rendered Markdown + LaTeX. cacheKey = "pid::field" (desktop mdCache). */
export function RichText({ text, cacheKey, className = '' }: { text: string; cacheKey?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = cacheKey ? mdCached(cacheKey, text) : mdToHtml(text);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = html; // sanitized by DOMPurify in mdToHtml
    applyOwnColours(el);
    void renderMath(el);
  }, [html]);
  return <div ref={ref} className={`md ${className}`} />;
}
