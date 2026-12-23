// Touch gestures for pen notes (2.12): what counts as a tap, zoom limits, and the hook on real touch events.
import { describe, expect, it, vi } from 'vitest';
import { createElement, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { clampZoom, tapAction, useTouchGestures, ZOOM_MAX, ZOOM_MIN } from '../../src/modules/ink/gestures';

describe('gesture rules', () => {
  it('quick, still multi-finger taps undo / redo; long, moving or one-finger ones do nothing', () => {
    expect(tapAction({ fingers: 2, ms: 120, moved: 3 })).toBe('undo');
    expect(tapAction({ fingers: 3, ms: 200, moved: 0 })).toBe('redo');
    expect(tapAction({ fingers: 1, ms: 100, moved: 0 })).toBeNull();
    expect(tapAction({ fingers: 2, ms: 600, moved: 0 })).toBeNull();
    expect(tapAction({ fingers: 2, ms: 100, moved: 40 })).toBeNull();
  });
  it('zoom stays within limits and is rounded', () => {
    expect(clampZoom(10)).toBe(ZOOM_MAX);
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(1.23456)).toBe(1.23);
  });
});

// jsdom has no TouchEvent constructor with lists: build events by hand
type P = { identifier: number; clientX: number; clientY: number; touchType?: string };
function touch(el: HTMLElement, type: string, touches: P[], changed: P[], t: number) {
  const e = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>;
  Object.defineProperty(e, 'touches', { value: touches });
  Object.defineProperty(e, 'changedTouches', { value: changed });
  Object.defineProperty(e, 'timeStamp', { value: t });
  el.dispatchEvent(e);
}

describe('useTouchGestures', () => {
  function mount() {
    const h = { onUndo: vi.fn(), onRedo: vi.fn(), onPinch: vi.fn(), onPinchEnd: vi.fn(), twoFingerPan: true };
    let el: HTMLDivElement | null = null;
    function Box() {
      const ref = useRef<HTMLDivElement>(null);
      useTouchGestures(ref, h);
      return createElement('div', { ref: (n: HTMLDivElement | null) => ((ref as { current: HTMLDivElement | null }).current = n, (el = n)) });
    }
    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => createRoot(host).render(createElement(Box)));
    return { h, el: el! };
  }
  const a = { identifier: 1, clientX: 100, clientY: 100 };
  const b = { identifier: 2, clientX: 160, clientY: 100 };
  const c = { identifier: 3, clientX: 220, clientY: 100 };

  it('two-finger tap → undo; three-finger tap → redo', () => {
    const { h, el } = mount();
    touch(el, 'touchstart', [a, b], [a, b], 0);
    touch(el, 'touchend', [], [a, b], 100);
    expect(h.onUndo).toHaveBeenCalledTimes(1);
    touch(el, 'touchstart', [a, b, c], [a, b, c], 1000);
    touch(el, 'touchend', [], [a, b, c], 1150);
    expect(h.onRedo).toHaveBeenCalledTimes(1);
  });

  it('a pinch zooms (and is not an undo); the Pencil is never a gesture', () => {
    const { h, el } = mount();
    touch(el, 'touchstart', [a, b], [a, b], 0);
    const b2 = { ...b, clientX: 220 };
    touch(el, 'touchmove', [a, b2], [b2], 50);
    expect(h.onPinch).toHaveBeenCalledWith(2, 160, 100);
    touch(el, 'touchend', [], [a, b2], 120);
    expect(h.onPinchEnd).toHaveBeenCalledWith(2, 160, 100);
    expect(h.onUndo).not.toHaveBeenCalled();
    const pencil = { ...b, touchType: 'stylus' };
    touch(el, 'touchstart', [a, pencil], [a, pencil], 2000);
    touch(el, 'touchend', [], [a, pencil], 2050);
    expect(h.onUndo).not.toHaveBeenCalled();
  });

  it('two fingers moving together scroll the page (fingers draw mode)', () => {
    const { el } = mount();
    el.scrollBy = vi.fn() as unknown as typeof el.scrollBy;
    touch(el, 'touchstart', [a, b], [a, b], 0);
    const a2 = { ...a, clientY: 60 };
    const b2 = { ...b, clientY: 60 };
    touch(el, 'touchmove', [a2, b2], [a2, b2], 30);
    expect(el.scrollBy).toHaveBeenCalledWith(0, 40);
  });
});
