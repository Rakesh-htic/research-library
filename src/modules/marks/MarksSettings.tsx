// Settings → Marks: rename, recolour, add or remove the status steps and flags of this database.
import { ColorPicker } from '../../ui/ColorPicker';
import { useState } from 'react';
import type { ViewProps } from '../types';
import { Button } from '../../ui/ui';
import { Ico, X } from '../../ui/icons';
import { marksConfig, newMarkDef, setMarksConfigOps, type MarkDef, type MarksConfig } from './marks';

export function MarksSettings({ session }: ViewProps) {
  const c = session.engine.collections;
  const cfg = marksConfig(c);
  const ro = session.engine.readOnly;
  const save = (next: MarksConfig, label: string) => session.engine.apply(setMarksConfigOps(session.engine.collections, next), { label });
  return (
    <section className="set-card">
      <h2>Marks</h2>
      <p className="muted small">Reading status steps and flags for this database. Stars are always 1–5.</p>
      <label className="mk-switch">
        <input type="checkbox" checked={!!cfg.personal} disabled={ro} onChange={e => save({ ...cfg, personal: e.target.checked || undefined }, e.target.checked ? 'Personal marks on' : 'Personal marks off')} />
        <span>
          Each person keeps their own marks
          <br />
          <span className="muted small">For shared databases. Others' marks show in Details.</span>
        </span>
      </label>
      <List title="Status steps" items={cfg.statuses} ro={ro} onChange={(items, label) => save({ ...cfg, statuses: items }, label)} />
      <List title="Flags" items={cfg.flags} ro={ro} onChange={(items, label) => save({ ...cfg, flags: items }, label)} />
    </section>
  );
}

function List({ title, items, ro, onChange }: { title: string; items: MarkDef[]; ro: boolean; onChange: (items: MarkDef[], label: string) => void }) {
  const [name, setName] = useState('');
  return (
    <div className="mk-cfg" aria-label={title}>
      <b className="small">{title}</b>
      {items.map((it, i) => (
        <div key={it.id} className="mk-cfg-row">
          <input
            className="input"
            aria-label={`Rename ${it.name}`}
            defaultValue={it.name}
            key={it.name}
            disabled={ro}
            maxLength={30}
            onBlur={e => e.target.value.trim() && e.target.value.trim() !== it.name && onChange(items.map(x => (x.id === it.id ? { ...x, name: e.target.value.trim() } : x)), 'Rename mark')}
            onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          <ColorPicker label={`Colour of ${it.name}`} value={it.color} size={18} disabled={ro} onChange={col => onChange(items.map(x => (x.id === it.id ? { ...x, color: col } : x)), 'Mark colour')} />
          {!ro && (
            <button type="button" className="mini" aria-label={`Remove ${it.name}`} onClick={() => onChange(items.filter(x => x.id !== it.id), `Remove “${it.name}”`)}>
              <Ico icon={X} size={14} />
            </button>
          )}
          {i === 0 && title === 'Flags' && <span className="muted small">F key</span>}
        </div>
      ))}
      {!ro && (
        <form
          className="mk-cfg-row"
          onSubmit={e => {
            e.preventDefault();
            if (!name.trim()) return;
            onChange([...items, newMarkDef(name, items.length % 8)], `Add “${name.trim()}”`);
            setName('');
          }}
        >
          <input className="input" aria-label={`New ${title === 'Flags' ? 'flag' : 'status step'}`} placeholder={title === 'Flags' ? 'New flag' : 'New step'} value={name} onChange={e => setName(e.target.value)} maxLength={30} />
          <Button size="sm" type="submit" disabled={!name.trim()}>
            Add
          </Button>
        </form>
      )}
    </div>
  );
}
