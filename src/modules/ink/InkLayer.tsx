// A drawing surface over a page (PDF page or sketch page): shows strokes; with a tool on, draws or erases.
// Pen pressure from Apple Pencil / Wacom; once a pen is seen, finger touches are ignored (palm rejection).
import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { hits, strokePath, type InkTool, type Stroke } from './ink';
import './ink.css';

let penSeen = false;
export type InkSettings = { tool: InkTool | null; color: string; size: number };

export function InkLayer(props: {
  strokes: Stroke[];
  w: number;
  h: number;
  ink: InkSettings;
  onAdd: (s: { tool: 'pen' | 'hl'; color: string; size: number; pts: number[] }) => void;
  onErase: (ids: string[]) => void;
}) {
  const { w, h, ink } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const pts = useRef<number[]>([]);
  const drawing = useRef(false);
  const active = !!ink.tool;

  const at = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }) => {
    const r = svg.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.pointerType === 'mouse' || !e.pressure ? 0.5 : e.pressure] as const;
  };
  const erase = (x: number, y: number) => {
    const rad = 10 / w;
    const hit = props.strokes.filter(s => !erasing.has(s.id) && hits(s, x, y, rad)).map(s => s.id);
    if (hit.length) setErasing(prev => new Set([...prev, ...hit]));
  };

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (!active || e.button !== 0) return;
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && penSeen) return; // palm / finger while writing with a pen
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const [x, y, p] = at(e);
    if (ink.tool === 'eraser') return erase(x, y);
    pts.current = [x, y, p];
    setLive([...pts.current]);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drawing.current) return;
    const evs = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
    for (const ev of evs) {
      const [x, y, p] = at(ev);
      if (ink.tool === 'eraser') erase(x, y);
      else pts.current.push(x, y, p);
    }
    if (ink.tool !== 'eraser') setLive([...pts.current]);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (ink.tool === 'eraser') {
      if (erasing.size) props.onErase([...erasing]);
      setErasing(new Set());
      return;
    }
    const p = pts.current;
    pts.current = [];
    setLive(null);
    if (p.length >= 6) props.onAdd({ tool: ink.tool === 'hl' ? 'hl' : 'pen', color: ink.color, size: ink.size, pts: p });
  };

  return (
    <svg
      ref={svg}
      className={`ink${active ? ' ink-on' : ''}${ink.tool === 'eraser' ? ' ink-eraser' : ''}`}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      data-testid="ink"
      aria-hidden="true"
    >
      {props.strokes.map(s => (
        <path key={s.id} d={strokePath(s, w, h)} fill={s.color} className={s.tool === 'hl' ? 'ink-hl' : undefined} opacity={erasing.has(s.id) ? 0.2 : undefined} data-stroke={s.id} />
      ))}
      {live && <path d={strokePath({ pts: live, size: ink.size, tool: ink.tool === 'hl' ? 'hl' : 'pen' }, w, h)} fill={ink.color} className={ink.tool === 'hl' ? 'ink-hl' : undefined} />}
    </svg>
  );
}
