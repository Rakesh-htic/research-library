// Touch gestures for pen notes (2.12): two-finger tap = undo, three-finger tap = redo, pinch = zoom,
// two-finger drag = scroll (when fingers draw). The Apple Pencil is never a gesture.
import { useEffect, useRef, type RefObject } from 'react';

const TAP_MS = 350;
const TAP_MOVE = 14; // px

/** What a quick multi-finger tap does. */
export function tapAction(t: { fingers: number; ms: number; moved: number }): 'undo' | 'redo' | null {
  if (t.ms > TAP_MS || t.moved > TAP_MOVE) return null;
  return t.fingers === 2 ? 'undo' : t.fingers === 3 ? 'redo' : null;
}
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 4;
export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

type Handlers = {
  onUndo: () => void;
  onRedo: () => void;
  /** live pinch: scale since the pinch began, around (cx, cy) in client px */
  onPinch: (scale: number, cx: number, cy: number) => void;
  onPinchEnd: (scale: number, cx: number, cy: number) => void;
  /** scroll with two fingers ourselves (fingers draw, so the browser can't pan) */
  twoFingerPan: boolean;
};

const fingers = (l: TouchList) => Array.from(l).filter(t => (t as Touch & { touchType?: string }).touchType !== 'stylus');

export function useTouchGestures(ref: RefObject<HTMLElement | null>, h: Handlers) {
  const hr = useRef(h);
  hr.current = h;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t0 = 0;
    let max = 0;
    let moved = 0;
    const start = new Map<number, { x: number; y: number }>();
    let pinch: { d0: number; scale: number; cx: number; cy: number; on: boolean } | null = null;
    let last: { cx: number; cy: number } | null = null;
    const two = (ts: Touch[]) => {
      const [a, b] = ts as [Touch, Touch];
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2 };
    };
    const onStart = (e: TouchEvent) => {
      const ts = fingers(e.touches);
      if (!ts.length) return;
      if (!start.size) {
        t0 = e.timeStamp;
        max = 0;
        moved = 0;
        pinch = null;
      }
      for (const t of fingers(e.changedTouches)) start.set(t.identifier, { x: t.clientX, y: t.clientY });
      max = Math.max(max, ts.length);
      if (ts.length === 2) {
        const g = two(ts);
        pinch = { d0: g.d, scale: 1, cx: g.cx, cy: g.cy, on: false };
        last = { cx: g.cx, cy: g.cy };
      } else if (ts.length > 2 && pinch) {
        if (pinch.on) hr.current.onPinchEnd(pinch.scale, pinch.cx, pinch.cy);
        pinch = null;
      }
    };
    const onMove = (e: TouchEvent) => {
      const ts = fingers(e.touches);
      for (const t of ts) {
        const s = start.get(t.identifier);
        if (s) moved = Math.max(moved, Math.hypot(t.clientX - s.x, t.clientY - s.y));
      }
      if (ts.length !== 2 || !pinch) return;
      const g = two(ts);
      const scale = pinch.d0 > 0 ? g.d / pinch.d0 : 1;
      if (!pinch.on && Math.abs(scale - 1) > 0.06) pinch.on = true;
      if (pinch.on) {
        if (e.cancelable) e.preventDefault();
        pinch.scale = scale;
        pinch.cx = g.cx;
        pinch.cy = g.cy;
        hr.current.onPinch(scale, g.cx, g.cy);
      } else if (hr.current.twoFingerPan && last) {
        if (e.cancelable) e.preventDefault();
        el.scrollBy(last.cx - g.cx, last.cy - g.cy);
      }
      last = { cx: g.cx, cy: g.cy };
    };
    const onEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) start.delete(t.identifier);
      if (pinch?.on && fingers(e.touches).length < 2) {
        hr.current.onPinchEnd(pinch.scale, pinch.cx, pinch.cy);
        pinch = null;
        max = 0; // a pinch is not a tap
      }
      if (fingers(e.touches).length) return;
      start.clear();
      const a = tapAction({ fingers: max, ms: e.timeStamp - t0, moved });
      if (a === 'undo') hr.current.onUndo();
      if (a === 'redo') hr.current.onRedo();
      max = 0;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref]);
}
