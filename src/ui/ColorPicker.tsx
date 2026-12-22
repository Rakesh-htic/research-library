// Colour picker used everywhere: suggested swatches + your own colour (the system colour wheel, with hex).
import { useEffect, useRef } from 'react';
import type { Color } from './colors';
import { dotColor, isHex } from './colors';

/** The system colour wheel; reports once, when the choice is made (native "change"), not on every drag. */
export function ColorInput({ label, value, onPick, disabled }: { label: string; value: string; onPick: (hex: string) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const cb = useRef(onPick);
  cb.current = onPick;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => cb.current(el.value.toLowerCase());
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);
  return <input ref={ref} type="color" aria-label={label} disabled={disabled} defaultValue={value} key={value} />;
}

/** `palette`: 'tags' = the 8 theme colours (stored as 0..7); or a list of colours (hex or names → `swatch(name)`). */
export function ColorPicker(props: {
  value: Color;
  onChange: (c: Color) => void;
  label: string;
  palette?: 'tags' | string[];
  swatch?: (c: string) => string;
  disabled?: boolean;
  size?: number;
}) {
  const pal: Color[] = props.palette && props.palette !== 'tags' ? props.palette : [0, 1, 2, 3, 4, 5, 6, 7];
  const paint = (c: Color) => (typeof c === 'string' && !isHex(c) && props.swatch ? props.swatch(c) : dotColor(c));
  const custom = isHex(props.value) && !pal.includes(props.value) ? props.value : '';
  const sz = props.size ?? 20;
  return (
    <span className="cpick" role="radiogroup" aria-label={props.label}>
      {pal.map((c, i) => (
        <button key={String(c)} type="button" role="radio" aria-checked={props.value === c} aria-label={typeof c === 'number' ? `Colour ${i + 1}` : `Colour ${c}`} className="cpick-sw" disabled={props.disabled} style={{ background: paint(c), width: sz, height: sz }} onClick={() => props.onChange(c)} />
      ))}
      <label className={`cpick-sw cpick-own${custom ? ' on' : ''}`} style={{ width: sz, height: sz, ...(custom ? { background: custom } : {}) }} title="Your own colour">
        <ColorInput label={`${props.label}: your own colour`} disabled={props.disabled} value={custom || (isHex(props.value) ? props.value : '#2b4c7e')} onPick={hex => props.onChange(hex)} />
      </label>
    </span>
  );
}
