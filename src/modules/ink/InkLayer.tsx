// A drawing surface over a page (PDF page or pen-note page): shows strokes; with a tool on, draws or erases.
// Pen pressure from Apple Pencil / Wacom. 2.12: pen kinds, partial eraser, hold still at the end = straight line,
// "Pencil only" (fingers scroll; the Pencil never scrolls), two fingers never draw.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { eraseSplit, hits, straighten, strokeLength, strokePath, type InkTool, type PenKind, type Stroke } from './ink';
import { useInk } from './InkToolbar';
import type { EraserMode } from './InkToolbar';
import './ink.css';

export type InkSettings = { tool: InkTool | null; color: string; size: number; pen?: PenKind; eraser?: EraserMode; pencilOnly?: boolean };
export type NewStroke = { tool: 'pen' | 'hl'; pen?: PenKind; color: string; size: number; pts: number[] };

const HOLD_MS = 450; // hold the pen still this long at the end of a stroke → straight line
const HOLD_MOVE = 0.006; // (page widths) moving less than this counts as holding still
const MIN_LINE = 0.03; // shorter strokes don't snap

export function InkLayer(props: {
  strokes: Stroke[];
  w: number;
  h: number;
  ink: InkSettings;
  onAdd: (s: NewStroke) => void;
  /** whole strokes removed; with the partial eraser also the pieces left of them */
  onErase: (ids: string[], pieces?: Omit<Stroke, 'id'>[]) => void;
}) {
  const { w, h, ink } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState<number[] | null>(null);
  // eraser in progress: whole strokes marked, or the pieces left of rubbed strokes
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [cut, setCut] = useState<Map<string, number[][]>>(new Map());
  const pts = useRef<number[]>([]);
  const drawing = useRef<number | null>(null); // the pointer that draws
  const touches = useRef(new Set<number>());
  const hold = useRef<{ x: number; y: number; timer: number; snapped: boolean }>({ x: 0, y: 0, timer: 0, snapped: false });
  const active = !!ink.tool;
  const partial = ink.tool === 'eraser' && ink.eraser === 'part';

  // Safari: keep the Apple Pencil from scrolling the page (fingers still scroll in "Pencil only")
  useEffect(() => {
    const el = svg.current;
    if (!el || !active) return;
    const stop = (e: TouchEvent) => {
      if (Array.from(e.changedTouches).some(t => (t as Touch & { touchType?: string }).touchType === 'stylus')) e.preventDefault();
    };
    el.addEventListener('touchstart', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    return () => {
      el.removeEventListener('touchstart', stop);
      el.removeEventListener('touchmove', stop);
    };
  }, [active]);

  const at = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }) => {
    const r = svg.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.pointerType === 'mouse' || !e.pressure ? 0.5 : e.pressure] as const;
  };
  const erase = (x: number, y: number) => {
    const rad = 10 / w;
    if (!partial) {
      const hit = props.strokes.filter(s => !erasing.has(s.id) && hits(s, x, y, rad)).map(s => s.id);
      if (hit.length) setErasing(prev => new Set([...prev, ...hit]));
      return;
    }
    setCut(prev => {
      let next: Map<string, number[][]> | null = null;
      for (const s of props.strokes) {
        const pieces = prev.get(s.id) ?? [s.pts];
        if (!pieces.some(p => hits({ pts: p }, x, y, rad))) continue;
        next ??= new Map(prev);
        next.set(s.id, pieces.flatMap(p => eraseSplit(p, x, y, rad)));
      }
      return next ?? prev;
    });
  };
  const cancel = () => {
    window.clearTimeout(hold.current.timer);
    drawing.current = null;
    pts.current = [];
    setLive(null);
    setErasing(new Set());
    setCut(new Map());
  };
  const armHold = (x: number, y: number) => {
    window.clearTimeout(hold.current.timer);
    hold.current.x = x;
    hold.current.y = y;
    hold.current.timer = window.setTimeout(() => {
      if (drawing.current === null || hold.current.snapped || strokeLength(pts.current) < MIN_LINE) return;
      hold.current.snapped = true;
      pts.current = straighten(pts.current);
      setLive([...pts.current]);
    }, HOLD_MS);
  };

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') touches.current.add(e.pointerId);
    if (!active || e.button !== 0) return;
    if (e.pointerType === 'pen' && !useInk.getState().penSeen) useInk.getState().set({ penSeen: true });
    if (e.pointerType === 'touch') {
      if (ink.pencilOnly) return; // fingers scroll and zoom
      if (touches.current.size > 1) return drawing.current !== null ? cancel() : undefined; // two fingers: a gesture, not ink
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = e.pointerId;
    const [x, y, p] = at(e);
    if (ink.tool === 'eraser') return erase(x, y);
    hold.current.snapped = false;
    pts.current = [x, y, p];
    setLive([...pts.current]);
    armHold(x, y);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    if (drawing.current !== e.pointerId) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    if (!evs.length) evs.push(e.nativeEvent);
    for (const ev of evs) {
      const [x, y, p] = at(ev);
      if (ink.tool === 'eraser') erase(x, y);
      else if (hold.current.snapped) pts.current = straighten([pts.current[0]!, pts.current[1]!, pts.current[2]!, x, y, p]);
      else {
        pts.current.push(x, y, p);
        if (Math.hypot(x - hold.current.x, y - hold.current.y) > HOLD_MOVE) armHold(x, y);
      }
    }
    if (ink.tool !== 'eraser') setLive([...pts.current]);
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    touches.current.delete(e.pointerId);
    if (drawing.current !== e.pointerId) return;
    window.clearTimeout(hold.current.timer);
    drawing.current = null;
    if (ink.tool === 'eraser') {
      if (partial) {
        if (cut.size) {
          const pieces: Omit<Stroke, 'id'>[] = [];
          for (const [id, ps] of cut) {
            const s = props.strokes.find(k => k.id === id)!;
            for (const p of ps) pieces.push({ pid: s.pid, where: s.where, page: s.page, tool: s.tool, ...(s.pen ? { pen: s.pen } : {}), color: s.color, size: s.size, pts: p });
          }
          props.onErase([...cut.keys()], pieces);
        }
        setCut(new Map());
      } else {
        if (erasing.size) props.onErase([...erasing]);
        setErasing(new Set());
      }
      return;
    }
    const p = pts.current;
    pts.current = [];
    setLive(null);
    if (p.length >= 6) props.onAdd({ tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(ink.tool === 'pen' && ink.pen ? { pen: ink.pen } : {}), color: ink.color, size: ink.size, pts: p });
  };
  const cls = (s: { tool: string; pen?: PenKind }) => (s.tool === 'hl' ? 'ink-hl' : s.pen === 'pencil' ? 'ink-pencil' : undefined);
  const livePen = ink.tool === 'pen' ? ink.pen : undefined;

  return (
    <svg
      ref={svg}
      className={`ink${active ? ' ink-on' : ''}${ink.tool === 'eraser' ? ' ink-eraser' : ''}${active && ink.pencilOnly ? ' ink-pencil-only' : ''}`}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={e => {
        touches.current.delete(e.pointerId);
        if (drawing.current === e.pointerId) cancel();
      }}
      data-testid="ink"
      aria-hidden="true"
    >
      {props.strokes.map(s => {
        const pieces = cut.get(s.id);
        if (pieces) return pieces.map((p, i) => <path key={`${s.id}.${i}`} d={strokePath({ ...s, pts: p }, w, h)} fill={s.color} className={cls(s)} data-stroke={s.id} />);
        return <path key={s.id} d={strokePath(s, w, h)} fill={s.color} className={cls(s)} opacity={erasing.has(s.id) ? 0.2 : undefined} data-stroke={s.id} />;
      })}
      {live && <path d={strokePath({ pts: live, size: ink.size, tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(livePen ? { pen: livePen } : {}) }, w, h)} fill={ink.color} className={cls({ tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(livePen ? { pen: livePen } : {}) })} />}
    </svg>
  );
}
