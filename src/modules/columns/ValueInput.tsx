import { useEffect, useRef, useState } from 'react';

/** One value editor for a column or template label of any non-text type. */
export function ValueInput(props: {
  type: string;
  options: string[];
  value: unknown;
  label: string;
  readOnly?: boolean;
  onCommit: (v: unknown) => void;
  onNewChoice?: (v: string) => void;
}) {
  const { type, value, readOnly, onCommit } = props;
  const shown = value == null ? '' : String(value);
  const [v, setV] = useState(shown);
  const [adding, setAdding] = useState(false);
  const timer = useRef(0);
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) setV(shown);
  }, [shown]);
  const commit = (x: string) => {
    window.clearTimeout(timer.current);
    dirty.current = false;
    if (x !== shown) onCommit(x);
  };
  const typing = (x: string) => {
    setV(x);
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(x), 700);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (readOnly) {
    if (type === 'link' && /^https?:\/\//i.test(shown))
      return (
        <a href={shown} target="_blank" rel="noopener noreferrer">
          {shown}
        </a>
      );
    return <span>{type === 'yesno' ? (shown === 'yes' ? 'Yes' : shown === 'no' ? 'No' : shown) : shown}</span>;
  }
  const cls = `input cv${shown ? ' filled' : ''}`;
  if (type === 'yesno')
    return (
      <select className={cls} aria-label={props.label} value={shown} onChange={e => commit(e.target.value)}>
        <option value="">—</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    );
  if (type === 'choice') {
    if (adding)
      return (
        <input
          className="input cv"
          autoFocus
          maxLength={80}
          placeholder="New choice, Enter"
          aria-label={`New choice for ${props.label}`}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const x = (e.target as HTMLInputElement).value.trim();
              setAdding(false);
              if (x) props.onNewChoice?.(x);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setAdding(false);
            }
          }}
          onBlur={e => {
            const x = e.target.value.trim();
            setAdding(false);
            if (x) props.onNewChoice?.(x);
          }}
        />
      );
    const opts = props.options.includes(shown) || !shown ? props.options : [...props.options, shown];
    return (
      <select
        className={cls}
        aria-label={props.label}
        value={shown}
        onChange={e => (e.target.value === '__new' ? setAdding(true) : commit(e.target.value))}
      >
        <option value="">—</option>
        {opts.map(o => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        {props.onNewChoice && <option value="__new">+ New choice…</option>}
      </select>
    );
  }
  const inputType = type === 'number' ? 'number' : type === 'date' ? 'date' : type === 'link' ? 'url' : 'text';
  return (
    <span className="cv-wrap">
      <input
        className={cls}
        type={inputType}
        step={type === 'number' ? 'any' : undefined}
        aria-label={props.label}
        placeholder={type === 'link' ? 'https://' : undefined}
        value={v}
        onChange={e => (type === 'date' ? (setV(e.target.value), commit(e.target.value)) : typing(e.target.value))}
        onBlur={() => dirty.current && commit(v)}
        onKeyDown={e => e.key === 'Enter' && commit(v)}
      />
      {type === 'link' && /^https?:\/\//i.test(shown) && (
        <a className="cv-open" href={shown} target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open link">
          ↗
        </a>
      )}
    </span>
  );
}
