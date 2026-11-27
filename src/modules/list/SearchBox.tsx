import { useEffect, useRef, useState } from 'react';
import { useList } from './store';
import { isAdvanced } from './query';
import { Popover } from '../../ui/ui';

const HELP: [string, string][] = [
  ['passivity tank', 'all words, anywhere'],
  ['"energy tank"', 'exact phrase'],
  ['a OR b · a AND b', 'either · both'],
  ['NOT a · -a', 'without'],
  ['(a OR b) -c', 'group'],
  ['title: venue: author:', 'in that field'],
  ['tag:pHRI · note:franka', 'my tags / my notes'],
  ['year:2025 · year:2023..2025', 'year, range, >2023'],
  ['kind:journal', 'Journal, Conference, Preprint…'],
  ['col:"Robot"=UR5e', 'my column equals'],
  ['col:DOF>6 · col:Robot~ur', 'compare · contains'],
  ['has:notes · has:pdf', 'also tags, abstract, cols'],
  ['is:added', 'papers I added'],
];

/** Top-bar search. "/" focuses it from anywhere outside a text box. */
export function SearchBox({ onType }: { onType?: () => void }) {
  const q = useList(s => s.q);
  const setQ = useList(s => s.setQ);
  const [v, setV] = useState(q);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setV(q), [q]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (v !== useList.getState().q) setQ(v);
    }, 120);
    return () => clearTimeout(t);
  }, [v, setQ]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === '/' && !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="search">
      <input
        ref={ref}
        type="search"
        className="input search-input"
        placeholder="Search…  (press / )"
        aria-label="Search papers"
        value={v}
        onChange={e => {
          setV(e.target.value);
          onType?.();
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            setV('');
            setQ('');
          }
        }}
      />
      {isAdvanced(v) && <span className="search-adv" title="Advanced search">ƒ</span>}
      <Popover
        label="Search syntax"
        align="end"
        trigger={
          <button type="button" className="search-help" aria-label="Search syntax help">
            ?
          </button>
        }
      >
        <div className="help-grid">
          {HELP.map(([a, b]) => (
            <div key={a} className="help-row">
              <code>{a}</code>
              <span>{b}</span>
            </div>
          ))}
        </div>
      </Popover>
    </div>
  );
}
