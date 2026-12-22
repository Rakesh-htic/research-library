// Over a page while a reader tool is on: click to pin a comment, or drag a box to capture a figure.
import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { PdfTool } from './tools';

export type Box = { x: number; y: number; w: number; h: number }; // 0..1 of the page

export function ToolLayer({ tool, onComment, onCapture }: { tool: PdfTool; onComment: (x: number, y: number) => void; onCapture: (b: Box) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  if (!tool) return null;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = el.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = at(e);
    if (tool === 'comment') return onComment(p.x, p.y);
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = p;
    setBox({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s) return;
    const p = at(e);
    setBox({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    const b = box;
    start.current = null;
    setBox(null);
    if (b && b.w > 0.02 && b.h > 0.02) onCapture(b);
  };
  return (
    <div ref={el} className={`toollayer toollayer-${tool}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="tool-layer">
      {box && <div className="capbox" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
    </div>
  );
}
