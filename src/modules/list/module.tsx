// List module: List + Not required views, row badge, rows-per-page setting, pinned filter groups.
import { Button } from '../../ui/ui';
import { headerStats } from '../../core/stats';
import type { ModuleDef, ViewProps } from '../types';
import { ListView } from './ListView';
import { dbSettings, setSettingOps } from './ops';
import { makeSamplePapers } from '../sample/sample';
import { PinSettings } from './FilterBar';

function ListSettings({ session }: ViewProps) {
  const c = session.engine.collections;
  const size = dbSettings(c).rowsPerPage;
  return (
    <section className="set-card">
      <h2>List</h2>
      <label className="field" style={{ maxWidth: 200 }}>
        <span>Rows per page</span>
        <select className="select" value={size} disabled={session.engine.readOnly} onChange={e => session.engine.apply(setSettingOps(c, { rowsPerPage: Number(e.target.value) }), { label: 'Rows per page' })}>
          {[25, 50, 100, 200, 500].map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {!session.engine.readOnly && (
        <Button size="sm" onClick={() => session.engine.apply(makeSamplePapers(), { by: 'import', label: 'Sample papers' })}>
          Load 50 sample papers
        </Button>
      )}
    </section>
  );
}

export const listModule: ModuleDef = {
  id: 'list',
  collections: ['papers', 'excluded', 'settings'],
  views: [
    { id: 'list', label: 'List', order: 10, component: ({ session }) => <ListView session={session} view="list" />, count: c => headerStats(c).inList },
    { id: 'out', label: 'Not required', order: 20, component: ({ session }) => <ListView session={session} view="out" />, count: c => headerStats(c).notRequired },
  ],
  settingsSections: [
    { id: 'list', order: 10, component: ListSettings },
    { id: 'list-filters', order: 11, component: PinSettings },
  ],
};
