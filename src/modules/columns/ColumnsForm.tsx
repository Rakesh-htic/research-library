import type { DbSession } from '../../core/sync';
import { colDefs, colVal } from '../../core/model';
import { newChoiceOps, setValOps } from './ops';
import { ValueInput } from './ValueInput';
import { TemplateCell } from './TemplateCell';

/** "My columns for this paper" in the editor: every non-text column, templates as forms. */
export function ColumnsForm({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const cols = colDefs(c).filter(d => d.type !== 'text');
  if (!cols.length) return <p className="muted small">No columns yet. Add some in My columns.</p>;
  return (
    <div className="colform">
      {cols.map(d =>
        d.type === 'template' ? (
          <fieldset key={d.id} className="colform-tpl">
            <legend>{d.name}</legend>
            <TemplateCell session={session} pid={pid} def={d} where="e" />
          </fieldset>
        ) : (
          <label key={d.id} className="tf">
            <span>{d.name}</span>
            <ValueInput
              type={d.type}
              options={d.options}
              value={colVal(c, pid, d.id)}
              label={d.name}
              readOnly={ro}
              onCommit={v => {
                const ops = setValOps(session.engine.collections, pid, d.id, v);
                if (ops.length) session.engine.apply(ops);
              }}
              onNewChoice={v => session.engine.apply(newChoiceOps(session.engine.collections, pid, d.id, v), { label: 'New choice' })}
            />
          </label>
        ),
      )}
    </div>
  );
}
