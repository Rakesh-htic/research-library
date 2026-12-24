// A drawing surface over a page (PDF page or pen-note page): shows strokes (and text boxes / images); with a tool
// on, draws, erases, selects or places text. Pen pressure from Apple Pencil / Wacom.
// 2.12: pen kinds, partial eraser, "Pencil only" (fingers scroll; the Pencil never scrolls), two fingers never draw.
// 2.13: hold still at the end of a stroke → a clean shape (line, circle, box, triangle …); lasso to move, resize,
// recolour, copy, cut, duplicate, delete; text tool.
import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { INK_COLORS, cachedPath, eraseSplit, hits, strokeLength, strokePath, type InkChange, type InkItem, type InkTool, type PenKind, type Stroke } from './ink';
import { recognize } from './shapes';
import { NO_MOVE, bounds, caught, copyToClip, moveItem, moveStroke, pasteFromClip, type Xform } from './lasso';
import { useInk } from './InkToolbar';
import type { EraserMode } from './InkToolbar';
import { Copy, CopyPlus, Ico, Scissors, Trash2 } from '../../ui/icons';
import './ink.css';

export type InkSettings = { tool: InkTool | null; color: string; size: number; pen?: PenKind; eraser?: EraserMode; pencilOnly?: boolean; /** hold to snap shapes (2.13.1; default on) */ shapes?: boolean };
export type NewStroke = { tool: 'pen' | 'hl'; pen?: PenKind; color: string; size: number; pts: number[] };

const HOLD_MS = 600; // hold the pen still this long at the end of a stroke → a clean shape (2.13.1: was 450)
const HOLD_MOVE = 0.006; // (page widths) moving less than this counts as holding still
const MIN_SHAPE = 0.05; // shorter strokes don't snap (2.13.1: was 0.03; letters were snapping)
const HANDLE = 18; // px: the resize handle

/** One finished stroke; redrawn only when it changes (its outline is cached). */
const StrokeView = memo(
  function StrokeView({ s, w, h, cls, faded, selected }: { s: Stroke; w: number; h: number; cls?: string; faded: boolean; selected: boolean }) {
    return <path d={cachedPath(s, w, h)} fill={s.color} className={cls} opacity={faded ? 0.2 : undefined} data-stroke={s.id} data-selected={selected ? '' : undefined} />;
  },
  (a, b) => a.s.pts === b.s.pts && a.s.color === b.s.color && a.s.size === b.s.size && a.s.pen === b.s.pen && a.s.tool === b.s.tool && a.w === b.w && a.h === b.h && a.cls === b.cls && a.faded === b.faded && a.selected === b.selected,
);

/** The layer that was used last (keyboard paste goes there). */
let activeLayer = '';

export function InkLayer(props: {
  strokes: Stroke[];
  w: number;
  h: number;
  ink: InkSettings;
  onAdd: (s: NewStroke) => void;
  /** whole strokes removed; with the partial eraser also the pieces left of them */
  onErase: (ids: string[], pieces?: Omit<Stroke, 'id'>[]) => void;
  /** 2.13: text boxes / images on this page, drawn under the ink */
  items?: InkItem[];
  renderItem?: (it: InkItem, w: number, h: number) => ReactNode;
  /** 2.13: lasso and paste changes (one undo step each) */
  onChange?: (ch: InkChange, label: string) => void;
  /** 2.13: text tool: tap on a text box to edit it, elsewhere for a new one */
  onText?: (at: InkItem | { x: number; y: number }) => void;
  /** 2.13: where this page is (pid / where / page), for paste */
  target?: { pid: string; where: 'pdf' | 'sketch'; page: number };
}) {
  const { w, h, ink } = props;
  const items = props.items ?? [];
  const svg = useRef<SVGSVGElement>(null);
  const key = props.target ? `${props.target.pid}|${props.target.where}|${props.target.page}` : '';
  // the stroke being written is drawn straight into this path (no page redraw per point, 2.13.1)
  const liveEl = useRef<SVGPathElement>(null);
  const frame = useRef(0);
  const lastP = useRef(0.5);
  // eraser in progress: whole strokes marked, or the pieces left of rubbed strokes
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [cut, setCut] = useState<Map<string, number[][]>>(new Map());
  // lasso: the loop being drawn, what is selected, and a move / resize in progress
  const [loop, setLoop] = useState<number[] | null>(null);
  const [sel, setSel] = useState<{ strokes: string[]; items: string[] } | null>(null);
  const [xf, setXf] = useState<Xform>(NO_MOVE);
  const drag = useRef<{ mode: 'move' | 'scale'; x: number; y: number; d0: number; ax: number; ay: number } | null>(null);
  const pts = useRef<number[]>([]);
  const drawing = useRef<number | null>(null); // the pointer that draws
  const touches = useRef(new Set<number>());
  const hold = useRef<{ x: number; y: number; timer: number; snapped: '' | 'line' | 'shape' }>({ x: 0, y: 0, timer: 0, snapped: '' });
  const active = !!ink.tool;
  const partial = ink.tool === 'eraser' && ink.eraser === 'part';
  const lasso = ink.tool === 'lasso' && !!props.onChange;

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
  // the selection ends when the lasso is put away
  useEffect(() => {
    if (ink.tool !== 'lasso') setSel(null);
  }, [ink.tool]);

  const selStrokes = sel ? props.strokes.filter(s => sel.strokes.includes(s.id)) : [];
  const selItems = sel ? items.filter(b => sel.items.includes(b.id)) : [];
  const box = sel ? bounds(selStrokes.map(s => moveStroke(s, xf)), selItems.map(b => moveItem(b, xf))) : null;
  const pad = 8 / w;

  const act = {
    copy: () => copyToClip(selStrokes, selItems, key),
    del: () => {
      props.onChange?.({ del: sel?.strokes, delItems: sel?.items }, 'Delete');
      setSel(null);
    },
    cut: () => {
      act.copy();
      props.onChange?.({ del: sel?.strokes, delItems: sel?.items }, 'Cut');
      setSel(null);
    },
    dup: () => {
      const t: Xform = { ...NO_MOVE, dx: 0.02, dy: 0.02 };
      props.onChange?.({ add: selStrokes.map(({ id: _i, ...s }) => (void _i, moveStroke(s, t))), addItems: selItems.map(({ id: _i, ...b }) => (void _i, moveItem(b, t))) }, 'Duplicate');
    },
    colour: (col: string) =>
      props.onChange?.({ set: selStrokes.filter(s => s.tool === 'pen').map(s => ({ ...s, color: col })), setItems: selItems.filter(b => b.kind === 'text').map(b => ({ ...b, color: col })) }, 'Recolour'),
    paste: () => {
      if (!props.target) return;
      const p = pasteFromClip(props.target.pid, props.target.where, props.target.page, key);
      if (p) props.onChange?.(p, 'Paste');
    },
  };
  // keyboard: Delete, Ctrl+C / X / D on the selection; Ctrl+V on the page used last; Esc drops the selection
  useEffect(() => {
    if (!lasso) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'v' && activeLayer === key) return (e.preventDefault(), act.paste());
      if (!sel) return;
      if (e.key === 'Delete' || e.key === 'Backspace') return (e.preventDefault(), act.del());
      if (e.key === 'Escape') return (e.preventDefault(), e.stopPropagation(), setSel(null));
      if (mod && k === 'c') return (e.preventDefault(), act.copy());
      if (mod && k === 'x') return (e.preventDefault(), act.cut());
      if (mod && k === 'd') return (e.preventDefault(), act.dup());
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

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
  const predicted = useRef<number[]>([]);
  const paintLive = () => {
    frame.current = 0;
    const el = liveEl.current;
    if (!el) return;
    // where the browser can, draw a little ahead of the pen (predicted points, never saved)
    const all = predicted.current.length && !hold.current.snapped ? [...pts.current, ...predicted.current] : pts.current;
    el.setAttribute('d', all.length >= 3 ? strokePath({ pts: all, size: ink.size, tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(ink.tool === 'pen' && ink.pen ? { pen: ink.pen } : {}) }, w, h) : '');
  };
  const showLive = () => {
    if (!frame.current) frame.current = requestAnimationFrame(paintLive);
  };
  const clearLive = () => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    liveEl.current?.setAttribute('d', '');
  };
  // the finished stroke stays drawn live until the page shows it (no flicker)
  useLayoutEffect(() => {
    if (drawing.current === null) clearLive();
  }, [props.strokes]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const cancel = () => {
    window.clearTimeout(hold.current.timer);
    drawing.current = null;
    drag.current = null;
    pts.current = [];
    clearLive();
    setLoop(null);
    setXf(NO_MOVE);
    setErasing(new Set());
    setCut(new Map());
  };
  const armHold = (x: number, y: number) => {
    window.clearTimeout(hold.current.timer);
    hold.current.x = x;
    hold.current.y = y;
    if (ink.shapes === false) return;
    hold.current.timer = window.setTimeout(() => {
      if (drawing.current === null || hold.current.snapped || strokeLength(pts.current) < MIN_SHAPE) return;
      const shape = recognize(pts.current, h / w);
      if (!shape) return; // handwriting: leave it
      hold.current.snapped = shape.kind === 'line' ? 'line' : 'shape';
      pts.current = shape.pts;
      showLive();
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
    activeLayer = key;
    const [x, y, p] = at(e);
    if (ink.tool === 'text') {
      const hit = items.find(b => b.kind === 'text' && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
      props.onText?.(hit ?? { x, y });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = e.pointerId;
    if (ink.tool === 'lasso') {
      if (box) {
        const hx = (box.x1 + pad) * w;
        const hy = (box.y1 + pad) * h;
        const sx = x * w;
        const sy = y * h;
        if (Math.hypot(sx - hx, sy - hy) <= HANDLE) {
          drag.current = { mode: 'scale', x, y, d0: Math.hypot(hx - box.x0 * w, hy - box.y0 * h), ax: box.x0, ay: box.y0 };
          return;
        }
        if (x >= box.x0 - pad && x <= box.x1 + pad && y >= box.y0 - pad && y <= box.y1 + pad) {
          drag.current = { mode: 'move', x, y, d0: 0, ax: 0, ay: 0 };
          return;
        }
      }
      setSel(null);
      setLoop([x, y]);
      return;
    }
    if (ink.tool === 'eraser') return erase(x, y);
    hold.current.snapped = '';
    lastP.current = p;
    pts.current = [x, y, p];
    const el = liveEl.current;
    if (el) {
      el.setAttribute('fill', ink.color);
      el.setAttribute('class', cls({ tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(ink.tool === 'pen' && ink.pen ? { pen: ink.pen } : {}) }) ?? '');
    }
    showLive();
    armHold(x, y);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    if (drawing.current !== e.pointerId) return;
    if (ink.tool === 'lasso') {
      const [x, y] = at(e);
      const d = drag.current;
      if (d?.mode === 'move') setXf({ ...NO_MOVE, dx: x - d.x, dy: y - d.y });
      else if (d?.mode === 'scale') setXf({ dx: 0, dy: 0, ax: d.ax, ay: d.ay, k: Math.max(0.1, Math.hypot(x * w - d.ax * w, y * h - d.ay * h) / (d.d0 || 1)) });
      else setLoop(l => (l ? [...l, x, y] : l));
      return;
    }
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    if (!evs.length) evs.push(e.nativeEvent);
    for (const ev of evs) {
      const [x, y, p] = at(ev);
      if (ink.tool === 'eraser') erase(x, y);
      else if (hold.current.snapped === 'line') pts.current = recognize([pts.current[0]!, pts.current[1]!, pts.current[2]!, x, y, p], h / w)?.pts ?? pts.current;
      else if (hold.current.snapped === 'shape') continue; // the shape stays as it snapped
      else {
        // smooth the pressure a little: sensor noise made bumpy edges
        const sp = p === 0.5 ? p : (lastP.current = lastP.current + 0.4 * (p - lastP.current));
        pts.current.push(x, y, Math.round(sp * 1000) / 1000);
        if (Math.hypot(x - hold.current.x, y - hold.current.y) > HOLD_MOVE) armHold(x, y);
      }
    }
    if (ink.tool !== 'eraser') {
      const pr = e.nativeEvent.getPredictedEvents?.() ?? [];
      predicted.current = pr.slice(0, 2).flatMap(ev => {
        const [x, y] = at(ev);
        return [x, y, lastP.current];
      });
      showLive();
    }
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    touches.current.delete(e.pointerId);
    if (drawing.current !== e.pointerId) return;
    window.clearTimeout(hold.current.timer);
    drawing.current = null;
    if (ink.tool === 'lasso') {
      const d = drag.current;
      drag.current = null;
      if (d && sel && (xf.dx || xf.dy || xf.k !== 1)) props.onChange?.({ set: selStrokes.map(s => moveStroke(s, xf)), setItems: selItems.map(b => moveItem(b, xf)) }, d.mode === 'scale' ? 'Resize' : 'Move');
      setXf(NO_MOVE);
      if (loop) {
        const got = caught(loop, props.strokes, items);
        setSel(got.strokes.length || got.items.length ? got : null);
        setLoop(null);
      }
      return;
    }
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
    predicted.current = [];
    if (frame.current || p.length >= 6) paintLive(); // draw the real end (no prediction) before the page takes over
    pts.current = [];
    if (p.length < 6) clearLive();
    if (p.length >= 6) props.onAdd({ tool: ink.tool === 'hl' ? 'hl' : 'pen', ...(ink.tool === 'pen' && ink.pen ? { pen: ink.pen } : {}), color: ink.color, size: ink.size, pts: p });
  };
  const cls = (s: { tool: string; pen?: PenKind }) => (s.tool === 'hl' ? 'ink-hl' : s.pen === 'pencil' ? 'ink-pencil' : undefined);
  const isSel = (id: string) => !!sel?.strokes.includes(id);
  const moving = xf.dx || xf.dy || xf.k !== 1;

  return (
    <>
      <svg
        ref={svg}
        className={`ink${active ? ' ink-on' : ''}${ink.tool === 'eraser' ? ' ink-eraser' : ''}${ink.tool === 'lasso' ? ' ink-lasso' : ''}${ink.tool === 'text' ? ' ink-text' : ''}${active && ink.pencilOnly ? ' ink-pencil-only' : ''}`}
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
        {props.renderItem && items.map(b => <g key={b.id} data-item={b.id}>{props.renderItem!(sel?.items.includes(b.id) && moving ? { ...b, ...moveItem(b, xf) } : b, w, h)}</g>)}
        {props.strokes.map(s => {
          const pieces = cut.get(s.id);
          if (pieces) return pieces.map((p, i) => <path key={`${s.id}.${i}`} d={strokePath({ ...s, pts: p }, w, h)} fill={s.color} className={cls(s)} data-stroke={s.id} />);
          const shown = isSel(s.id) && moving ? moveStroke(s, xf) : s;
          return <StrokeView key={s.id} s={shown} w={w} h={h} cls={cls(s)} faded={erasing.has(s.id)} selected={isSel(s.id)} />;
        })}
        <path ref={liveEl} className="ink-live" data-testid="ink-live" />
        {loop && loop.length >= 4 && <polygon className="ink-loop" points={loop.map((v, i) => (i % 2 ? v * h : v * w).toFixed(1)).join(' ')} />}
        {box && (
          <g className="ink-sel" data-testid="ink-selection">
            <rect x={(box.x0 - pad) * w} y={(box.y0 - pad) * h} width={(box.x1 - box.x0 + 2 * pad) * w} height={(box.y1 - box.y0 + 2 * pad) * h} />
            <circle className="ink-handle" cx={(box.x1 + pad) * w} cy={(box.y1 + pad) * h} r={7} data-testid="ink-resize" />
          </g>
        )}
      </svg>
      {box && !moving && !drag.current && (
        <div className="ink-selmenu" role="toolbar" aria-label="Selection" style={{ left: Math.max(4, (box.x0 - pad) * w), top: box.y0 * h > 60 ? (box.y0 - pad) * h - 44 : (box.y1 + pad) * h + 12 }} onPointerDown={e => e.stopPropagation()}>
          {INK_COLORS.map(col => (
            <button key={col} type="button" className="ink-selsw" aria-label={`Colour ${col}`} style={{ background: col }} onClick={() => act.colour(col)} />
          ))}
          <span className="ink-selsep" />
          <button type="button" className="tool" aria-label="Copy" title="Copy (Ctrl+C)" onClick={act.copy}>
            <Ico icon={Copy} size={15} />
          </button>
          <button type="button" className="tool" aria-label="Cut" title="Cut (Ctrl+X)" onClick={act.cut}>
            <Ico icon={Scissors} size={15} />
          </button>
          <button type="button" className="tool" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={act.dup}>
            <Ico icon={CopyPlus} size={15} />
          </button>
          <button type="button" className="tool" aria-label="Delete selection" title="Delete (Del)" onClick={act.del}>
            <Ico icon={Trash2} size={15} />
          </button>
        </div>
      )}
    </>
  );
}
