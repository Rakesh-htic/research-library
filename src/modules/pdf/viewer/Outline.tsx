// The paper's own outline (bookmarks / sections), if it has one: click to jump.
import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

type Item = { title: string; dest: unknown; items: Item[] };

export function Outline({ doc, onDest }: { doc: PDFDocumentProxy; onDest: (dest: unknown) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    let alive = true;
    doc
      .getOutline()
      .then(o => alive && setItems((o ?? []) as unknown as Item[]))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [doc]);
  if (!items) return <p className="muted small">Reading the outline…</p>;
  if (!items.length) return <p className="muted small">This PDF has no outline.</p>;
  const tree = (list: Item[], depth: number) => (
    <ul className="outline" data-depth={depth}>
      {list.map((it, i) => (
        <li key={i}>
          <button type="button" onClick={() => onDest(it.dest)} disabled={!it.dest}>
            {it.title}
          </button>
          {it.items?.length > 0 && depth < 3 && tree(it.items, depth + 1)}
        </li>
      ))}
    </ul>
  );
  return <nav aria-label="Outline">{tree(items, 0)}</nav>;
}
