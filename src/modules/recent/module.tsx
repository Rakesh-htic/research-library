// Recent: papers you opened, read (PDF) or edited. A view, a "Recently used" filter, synced in recent.json.
import { Clock } from '../../ui/icons';
import { activity } from '../../core/activity';
import type { DbSession } from '../../core/sync';
import { useEditor } from '../editor/store';
import type { ModuleDef } from '../types';
import { RecentView } from './RecentView';
import { startRecent, touch, useRecent } from './recent';

activity.on(touch);
useEditor.subscribe((s, prev) => {
  if (s.pid && s.pid !== prev.pid) activity.emit(s.pid, 'opened');
});

const PER_PAPER = new Set(['notes', 'colvals', 'papertags', 'files', 'papers']);
let unsub: (() => void) | null = null;
function watchEdits(s: DbSession) {
  unsub?.();
  unsub = s.engine.subscribe(evs => {
    for (const e of evs) {
      if (e.op === 'file' || e.op === 'purge' || e.by !== 'user') continue;
      if (PER_PAPER.has(e.col)) activity.emit(e.docId, 'edited');
      else if (e.col === 'annotations') activity.emit(String(((e.after ?? e.before) as { pid?: string } | null)?.pid ?? ''), 'edited');
    }
  });
}

const WINDOWS: { v: number; l: string }[] = [
  { v: 1, l: 'Today' },
  { v: 7, l: '7 days' },
  { v: 30, l: '30 days' },
];

export const recentModule: ModuleDef = {
  id: 'recent',
  views: [{ id: 'recent', label: 'Recent', icon: Clock, order: 15, component: RecentView }],
  onOpen: s => {
    void startRecent(s);
    watchEdits(s);
  },
  filterGroups: [
    {
      id: 'recent',
      label: 'Recently used',
      order: 15,
      active: ({ value }) => (value ? 1 : 0),
      clear: ({ setValue }) => setValue(undefined),
      render: ({ value, setValue }) =>
        WINDOWS.map(w => (
          <button key={w.v} type="button" className="chip" aria-pressed={value === w.v} onClick={() => setValue(value === w.v ? undefined : w.v)}>
            {w.l}
          </button>
        )),
      test: (p, _c, value) => {
        const it = useRecent.getState().items[p.id];
        return !!it && Date.now() - Date.parse(it.t) < Number(value) * 86_400_000;
      },
    },
  ],
};
