import { Ico, X } from '../../ui/icons';
import { useState } from 'react';
import { colDefs, type ColDef } from '../../core/model';
import type { Op } from '../../core/engine';
import { Button } from '../../ui/ui';
import type { ViewProps } from '../types';
import { AddLabel } from './TemplateCell';
import {
  CTYPES,
  FTYPES,
  SUGG,
  colByName,
  colCount,
  createColOps,
  deleteColOps,
  deleteLabelOps,
  moveColOps,
  moveLabelOps,
  parseOpts,
  renameColOps,
  retypeColOps,
  setHiddenOps,
  setOptionsOps,
  updateLabelOps,
} from './ops';
import './columns.css';

/** My columns: create (or one-click suggestions), rename, retype, choices, template labels, order (drag), show/hide, delete. */
export function ColumnsView({ session }: ViewProps) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const cols = colDefs(c);
  const [name, setName] = useState('');
  const [type, setType] = useState('text');
  const [extra, setExtra] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);

  const run = (fn: () => Op[], label?: string) => {
    setMsg('');
    try {
      const ops = fn();
      if (ops.length) session.engine.apply(ops, label ? { label } : {});
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  const create = (n: string, t: string, x: unknown[]) =>
    run(() => {
      const r = createColOps(session.engine.collections, n, t, x);
      setMsg(`Created “${n.trim()}”.`);
      return r.ops;
    }, `Create column “${n.trim()}”`);
  const sugg = SUGG.filter(s => !colByName(c, s[0]));

  return (
    <div className="cols-view">
      {!ro && (
        <section className="set-card">
          <h2>New column</h2>
          <form
            className="nc-row"
            onSubmit={e => {
              e.preventDefault();
              create(name, type, parseOpts(extra));
              setName('');
              setExtra('');
            }}
          >
            <input className="input" maxLength={60} placeholder="Column name, e.g. Robot, DOF, Loop rate (Hz)" aria-label="Column name" value={name} onChange={e => setName(e.target.value)} />
            <select className="select" aria-label="Column type" value={type} onChange={e => setType(e.target.value)}>
              {Object.entries(CTYPES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            {(type === 'choice' || type === 'template') && (
              <input
                className="input"
                aria-label={type === 'choice' ? 'Choices' : 'Labels'}
                placeholder={type === 'choice' ? 'Choices, comma separated' : 'Labels, comma separated (optional)'}
                value={extra}
                onChange={e => setExtra(e.target.value)}
              />
            )}
            <Button type="submit" variant="primary" disabled={!name.trim()}>
              Create column
            </Button>
          </form>
          <div className="nc-sugg">
            <span className="flab">Quick add</span>
            {sugg.length ? (
              sugg.map(s => (
                <button key={s[0]} type="button" className="chip" onClick={() => create(s[0], s[1], (s[2] as unknown[] | undefined) ?? [])}>
                  + {s[0]}
                </button>
              ))
            ) : (
              <span className="muted small">All quick-add columns are in use.</span>
            )}
          </div>
          {msg && (
            <p className="note" role="status">
              {msg}
            </p>
          )}
        </section>
      )}

      <table className="ttable ctable">
        <thead>
          <tr>
            <th aria-label="Order" />
            <th>Column</th>
            <th>Type</th>
            <th>Choices / labels</th>
            <th>Filled</th>
            <th>Show</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {cols.length ? (
            cols.map((d, i) => (
              <tr
                key={d.id}
                className={drag === d.id ? 'dragging' : ''}
                draggable={!ro}
                onDragStart={e => (setDrag(d.id), e.dataTransfer.setData('text/plain', d.id))}
                onDragEnd={() => setDrag(null)}
                onDragOver={e => drag && e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  if (drag && drag !== d.id) run(() => moveColOps(session.engine.collections, drag, i), 'Reorder columns');
                  setDrag(null);
                }}
              >
                <td className="c-order">
                  <span className="grip" aria-hidden="true">
                    ⋮⋮
                  </span>
                  <button type="button" className="mini" aria-label={`Move ${d.name} up`} disabled={ro || i === 0} onClick={() => run(() => moveColOps(session.engine.collections, d.id, i - 1), 'Reorder columns')}>
                    ↑
                  </button>
                  <button type="button" className="mini" aria-label={`Move ${d.name} down`} disabled={ro || i === cols.length - 1} onClick={() => run(() => moveColOps(session.engine.collections, d.id, i + 1), 'Reorder columns')}>
                    ↓
                  </button>
                </td>
                <td>
                  <input
                    className="input"
                    key={d.name}
                    defaultValue={d.name}
                    maxLength={60}
                    disabled={ro}
                    aria-label={`Rename column ${d.name}`}
                    onBlur={e => run(() => renameColOps(session.engine.collections, d.id, e.target.value), 'Rename column')}
                    onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  />
                </td>
                <td>
                  <select className="select" aria-label={`Type of ${d.name}`} value={d.type} disabled={ro} onChange={e => run(() => retypeColOps(session.engine.collections, d.id, e.target.value), 'Change column type')}>
                    {Object.entries(CTYPES).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="c-extra">
                  {d.type === 'choice' ? (
                    <input
                      className="input"
                      key={d.options.join(',')}
                      defaultValue={d.options.join(', ')}
                      disabled={ro}
                      aria-label={`Choices of ${d.name}`}
                      onBlur={e => run(() => setOptionsOps(session.engine.collections, d.id, parseOpts(e.target.value)), 'Edit choices')}
                    />
                  ) : d.type === 'template' ? (
                    <LabelManager d={d} ro={ro} run={run} session={session} />
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{colCount(c, d.id)}</td>
                <td>
                  <input type="checkbox" aria-label={`Show ${d.name} in table`} checked={!d.hidden} disabled={ro} onChange={e => run(() => setHiddenOps(session.engine.collections, d.id, !e.target.checked), 'Show / hide column')} />
                </td>
                <td>
                  {!ro &&
                    (confirm === d.id ? (
                      <span className="set-row" style={{ margin: 0 }}>
                        <Button size="sm" variant="danger" onClick={() => (run(() => deleteColOps(session.engine.collections, d.id), `Delete column “${d.name}”`), setConfirm(null))}>
                          Delete column and {colCount(c, d.id)} values
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                          Keep
                        </Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => setConfirm(d.id)}>
                        Delete
                      </Button>
                    ))}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="muted">
                No columns yet. Create one above, or use a Quick add button.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function LabelManager({ d, ro, run, session }: { d: ColDef; ro: boolean; run: (fn: () => Op[], label?: string) => void; session: ViewProps['session'] }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const c = () => session.engine.collections;
  return (
    <div className="tfm">
      {d.fields.map((f, i) => (
        <div key={f.id} className="tfr">
          <button type="button" className="mini" aria-label={`Move label ${f.label} up`} disabled={ro || i === 0} onClick={() => run(() => moveLabelOps(c(), d.id, f.id, -1), 'Reorder labels')}>
            ↑
          </button>
          <button type="button" className="mini" aria-label={`Move label ${f.label} down`} disabled={ro || i === d.fields.length - 1} onClick={() => run(() => moveLabelOps(c(), d.id, f.id, 1), 'Reorder labels')}>
            ↓
          </button>
          <input
            className="input"
            key={f.label}
            defaultValue={f.label}
            maxLength={60}
            disabled={ro}
            aria-label={`Rename label ${f.label}`}
            onBlur={e => run(() => updateLabelOps(c(), d.id, f.id, { label: e.target.value }), 'Rename label')}
            onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          <select className="select" aria-label={`Type of label ${f.label}`} value={f.type} disabled={ro} onChange={e => run(() => updateLabelOps(c(), d.id, f.id, { type: e.target.value }), 'Change label type')}>
            {Object.entries(FTYPES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {f.type === 'choice' && (
            <input
              className="input"
              key={f.options.join(',')}
              defaultValue={f.options.join(', ')}
              disabled={ro}
              aria-label={`Choices of ${f.label}`}
              onBlur={e => run(() => updateLabelOps(c(), d.id, f.id, { options: parseOpts(e.target.value) }), 'Edit choices')}
            />
          )}
          {!ro &&
            (confirm === f.id ? (
              <>
                <Button size="sm" variant="danger" onClick={() => (run(() => deleteLabelOps(c(), d.id, f.id), `Delete label “${f.label}”`), setConfirm(null))}>
                  Remove label and its values
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  Keep
                </Button>
              </>
            ) : (
              <button type="button" className="mini" aria-label={`Remove label ${f.label}`} onClick={() => setConfirm(f.id)}>
                <Ico icon={X} />
              </button>
            ))}
        </div>
      ))}
      {!ro && <AddLabel session={session} colId={d.id} />}
    </div>
  );
}
