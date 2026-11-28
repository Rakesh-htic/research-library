import { useState } from 'react';
import type { DbSession } from '../../core/sync';
import { colVal, fieldText, type ColDef } from '../../core/model';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import { useEditor } from '../editor/store';
import { FTYPES, addLabelOps, newChoiceOps, parseOpts, setTplValOps } from './ops';
import { ValueInput } from './ValueInput';
import { MiniText } from './MiniText';

const empty = (x: unknown) => x === '' || x == null;

/** Filled labels only (view mode). Text and choice labels render as Markdown + LaTeX. */
export function TemplateView({ def, value, pid }: { def: ColDef; value: unknown; pid: string }) {
  const o = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const filled = def.fields.filter(f => !empty(o[f.id]));
  if (!filled.length) return null;
  return (
    <dl className="tplv">
      {filled.map(f => {
        const t = fieldText(f, o[f.id]);
        return (
          <div key={f.id}>
            <dt>{f.label}</dt>
            <dd>
              {f.type === 'text' || f.type === 'choice' ? (
                <RichText text={t} cacheKey={`${pid}::t|${def.id}|${f.id}`} />
              ) : f.type === 'link' && /^https?:\/\//i.test(t) ? (
                <a href={t} target="_blank" rel="noopener noreferrer">
                  {t}
                </a>
              ) : (
                t
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Template (form) value of one paper. where 't' = table (view ↔ edit), 'e' = editor panel (always edit). */
export function TemplateCell({ session, pid, def, where }: { session: DbSession; pid: string; def: ColDef; where: 't' | 'e' }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const [open, setOpen] = useState(false);
  const value = colVal(c, pid, def.id);
  const o = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const editing = !ro && (where === 'e' || open);
  const apply = (ops: Parameters<typeof session.engine.apply>[0], label?: string) => ops.length && session.engine.apply(ops, label ? { label } : {});

  if (!editing) {
    const has = def.fields.some(f => !empty(o[f.id]));
    if (!has)
      return ro ? (
        <span className="muted small">—</span>
      ) : (
        <button type="button" className="rcell rcell-empty linkish" onClick={() => setOpen(true)}>
          + Fill {def.name}
        </button>
      );
    return (
      <div className="tplbox" role="button" tabIndex={0} title="Click to edit" onClick={e => !ro && !(e.target as HTMLElement).closest('a') && setOpen(true)} onKeyDown={e => e.key === 'Enter' && !ro && setOpen(true)}>
        <TemplateView def={def} value={value} pid={pid} />
      </div>
    );
  }

  return (
    <div className="tplform">
      {def.fields.length ? (
        def.fields.map(f => (
          <label key={f.id} className="tf">
            <span>{f.label}</span>
            {f.type === 'text' ? (
              <MiniText
                value={String(o[f.id] ?? '')}
                label={`${def.name} › ${f.label}`}
                onCommit={v => apply(setTplValOps(session.engine.collections, pid, def.id, f.id, v))}
                onBig={() => useEditor.getState().open(pid, `t|${def.id}|${f.id}`)}
              />
            ) : (
              <ValueInput
                type={f.type}
                options={f.options}
                value={o[f.id]}
                label={`${def.name} › ${f.label}`}
                onCommit={v => apply(setTplValOps(session.engine.collections, pid, def.id, f.id, v))}
                onNewChoice={v => apply(newChoiceOps(session.engine.collections, pid, def.id, v, f.id), 'New choice')}
              />
            )}
          </label>
        ))
      ) : (
        <p className="muted small">No labels yet. Add the first one; it appears on every paper.</p>
      )}
      <AddLabel session={session} colId={def.id} />
      {where === 't' && (
        <div>
          <Button size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

export function AddLabel({ session, colId }: { session: DbSession; colId: string }) {
  const [label, setLabel] = useState('');
  const [type, setType] = useState('text');
  const [opts, setOpts] = useState('');
  const [msg, setMsg] = useState('');
  const add = () => {
    try {
      const r = addLabelOps(session.engine.collections, colId, label, type, parseOpts(opts));
      session.engine.apply(r.ops, { label: 'Add label' });
      setLabel('');
      setOpts('');
      setMsg('');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="tpladd">
      <input
        className="input"
        maxLength={60}
        placeholder="New label, e.g. F/T sensor"
        aria-label="New label"
        value={label}
        onChange={e => setLabel(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())}
      />
      <select className="select" aria-label="Type of the new label" value={type} onChange={e => setType(e.target.value)}>
        {Object.entries(FTYPES).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      {type === 'choice' && <input className="input" placeholder="Choices, comma separated" aria-label="Choices" value={opts} onChange={e => setOpts(e.target.value)} />}
      <Button size="sm" onClick={add}>
        + Add label
      </Button>
      {msg && (
        <span className="form-error" role="status">
          {msg}
        </span>
      )}
    </div>
  );
}
