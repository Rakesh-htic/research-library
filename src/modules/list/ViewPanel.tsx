// "View ▾" above the table: tick the columns you want to see (built-in + my columns), rows per page,
// reset widths. Saved in the database (synced).
import type { DbSession } from '../../core/sync';
import { colDefs } from '../../core/model';
import { Button, Popover } from '../../ui/ui';
import { setHiddenOps } from '../columns/ops';
import { BUILTIN_COLS, hiddenCols, savedWidths, setHiddenColOps } from './colWidths';
import { dbSettings, setSettingOps } from './ops';
import { useStatsBar } from '../../views/sidebar';
import { moduleListColumns } from '../registry';

export function ViewPanel({ session }: { session: DbSession }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const hid = hiddenCols(c);
  const mine = colDefs(c);
  const nHidden = [...BUILTIN_COLS.map(b => b.key), ...moduleListColumns().map(m => 'm:' + m.id)].filter(k => hid.has(k)).length + mine.filter(d => d.hidden).length;
  const stats = useStatsBar();
  const apply = (ops: Parameters<typeof session.engine.apply>[0], label: string) => ops.length && session.engine.apply(ops, { label });
  return (
    <Popover
      label="View"
      trigger={
        <Button size="sm" aria-label="View: columns shown">
          View{nHidden ? ` (${nHidden} hidden)` : ''} ▾
        </Button>
      }
    >
      <div className="viewp" data-testid="view-panel">
        <b>Columns shown</b>
        <label className="viewp-row muted">
          <input type="checkbox" checked disabled /> Title (always)
        </label>
        {[...BUILTIN_COLS, ...moduleListColumns().map(m => ({ key: 'm:' + m.id, label: m.label }))].map(b => (
          <label key={b.key} className="viewp-row">
            <input type="checkbox" checked={!hid.has(b.key)} disabled={ro} onChange={e => apply(setHiddenColOps(session.engine.collections, b.key, !e.target.checked), `${e.target.checked ? 'Show' : 'Hide'} ${b.label}`)} /> {b.label}
          </label>
        ))}
        {mine.length > 0 && <b className="viewp-sub">My columns</b>}
        {mine.map(d => (
          <label key={d.id} className="viewp-row">
            <input type="checkbox" checked={!d.hidden} disabled={ro} onChange={e => apply(setHiddenOps(session.engine.collections, d.id, !e.target.checked), `${e.target.checked ? 'Show' : 'Hide'} ${d.name}`)} /> {d.name}
          </label>
        ))}
        <div className="viewp-foot">
          <label className="viewp-row">
            <input type="checkbox" checked={stats.on} onChange={e => stats.set(e.target.checked)} /> Show stats bar (this device)
          </label>
          <label className="viewp-row">
            Rows per page
            <select className="select fsel" value={dbSettings(c).rowsPerPage} disabled={ro} onChange={e => apply(setSettingOps(c, { rowsPerPage: Number(e.target.value) }), 'Rows per page')}>
              {[25, 50, 100, 200, 500].map(n => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {Object.keys(savedWidths(c)).length > 0 && !ro && (
            <button type="button" className="linkbtn" onClick={() => apply(setSettingOps(c, { colWidths: {} }), 'Reset column widths')}>
              Reset all column widths
            </button>
          )}
        </div>
      </div>
    </Popover>
  );
}
