// List module: List view, rows-per-page setting, pinned filter groups; turns old Not required ticks into a tag.
import { Button } from '../../ui/ui';
import { headerStats } from '../../core/stats';
import type { ModuleDef, ViewProps } from '../types';
import { ListView } from './ListView';
import { dbSettings, setSettingOps } from './ops';
import { makeSamplePapers } from '../sample/sample';
import { PinSettings } from './FilterBar';
import { ViewPanel } from './ViewPanel';
import { SideViews } from './SideViews';
import { excludedToTagOps } from '../../core/notRequired';
import { shortId } from '../../core/ids';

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
    { id: 'list', label: 'All papers', order: 10, component: ({ session, dbId }) => <ListView session={session} dbId={dbId} />, count: c => headerStats(c).inList },
  ],
  // saved "Not required" ticks become the tag "Not required" (one undoable action)
  onOpen: session => {
    const ops = excludedToTagOps(session.engine.collections, () => shortId('t'));
    if (ops.length) session.engine.apply(ops, { by: 'import', label: 'Not required → tag' });
  },
  sideSections: [{ id: 'views', order: 10, render: ({ session, dbId }) => <SideViews session={session} dbId={dbId} /> }],
  listButtons: [{ id: 'view', order: 5, render: ({ session }) => <ViewPanel session={session} /> }],
  settingsSections: [
    { id: 'list', order: 10, component: ListSettings },
    { id: 'list-filters', order: 11, component: PinSettings },
  ],
};
