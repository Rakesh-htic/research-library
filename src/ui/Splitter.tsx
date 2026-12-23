// A drag handle between two panes (2.10). Mouse, touch, pen and keyboard (← → / Home End); double-click resets.
// `value` is whatever the owner measures (px or a fraction); `fromPointer` turns a pointer x into a new value.
import { useRef } from 'react';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  /** keyboard step, in the same unit as value */
  step: number;
  /** pointer x (client px) → new value */
  fromPointer: (clientX: number) => number;
  onChange: (v: number) => void;
  onReset: () => void;
  /** + = arrow-right makes the value bigger (default); − = arrow-left makes it bigger */
  dir?: 1 | -1;
  className?: string;
  /** what the value means to a screen reader, e.g. "42 %" */
  valueText?: string;
};

export function Splitter({ label, value, min, max, step, fromPointer, onChange, onReset, dir = 1, className, valueText }: Props) {
  const drag = useRef(false);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div
      className={`splitter${className ? ' ' + className : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      {...(valueText ? { 'aria-valuetext': valueText } : {})}
      tabIndex={0}
      title={`${label}: drag · double-click resets`}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add('is-resizing');
      }}
      onPointerMove={e => drag.current && onChange(clamp(fromPointer(e.clientX)))}
      onPointerUp={e => {
        drag.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
        document.body.classList.remove('is-resizing');
      }}
      onPointerCancel={() => {
        drag.current = false;
        document.body.classList.remove('is-resizing');
      }}
      onDoubleClick={onReset}
      onKeyDown={e => {
        const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key as 'ArrowLeft' | 'ArrowRight'];
        if (k) onChange(clamp(value + k * dir * step));
        else if (e.key === 'Home') onChange(dir === 1 ? min : max);
        else if (e.key === 'End') onChange(dir === 1 ? max : min);
        else if (e.key === 'Enter') onReset();
        else return;
        e.preventDefault();
      }}
    />
  );
}

