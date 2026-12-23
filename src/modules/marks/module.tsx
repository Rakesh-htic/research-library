// Paper marks (2.0): reading status, 1–5 star relevance, flags. Table columns, title-cell flags, a Details
// section with keys, filters (Status / Relevance / Flags) and a settings card. All through module hooks.
import type { ModuleDef } from '../types';
import { markOf as markOfShared, marksConfig } from './marks';
import { me } from './me';
import { DetailsMarks, FlagChips, Stars, StatusPill } from './MarksUI';
import { MarksSettings } from './MarksSettings';
import { toggle } from '../list/store';
import type { Collections } from '../../core/schemas';

const markOf = (c: Collections, pid: string) => markOfShared(c, pid, me());

const chip = (on: boolean, label: string, onClick: () => void, key: string) => (
  <button key={key} type="button" className="chip" aria-pressed={on} onClick={onClick}>
    {label}
  </button>
);

export const marksModule: ModuleDef = {
  id: 'marks',
  collections: ['marks', 'pmarks'],
  listColumns: [
    {
      id: 'status',
      label: 'Status',
      order: 10,
      width: 118,
      render: (p, { session }) => <StatusPill session={session} pid={p.id} title={p.title} />,
      // in the order of the steps; no status last
      sortValue: (p, c) => {
        const i = marksConfig(c).statuses.findIndex(s => s.id === markOf(c, p.id).status);
        return i < 0 ? 999 : i;
      },
    },
    {
      id: 'stars',
      label: 'Relevance',
      order: 20,
      width: 108,
      render: (p, { session }) => <Stars session={session} pid={p.id} title={p.title} />,
      sortValue: (p, c) => -(markOf(c, p.id).stars ?? 0),
    },
  ],
  rowBadges: [{ id: 'flags', render: (p, ctx) => <FlagChips session={ctx.session} pid={p.id} /> }],
  detailsSections: [{ id: 'marks', label: 'Marks', order: 10, render: ({ session, pid }) => <DetailsMarks session={session} pid={pid} /> }],
  filterGroups: [
    {
      id: 'status',
      label: 'Status',
      order: 12,
      pinned: false,
      active: ({ value }) => ((value as string[] | undefined)?.length ?? 0),
      clear: ({ setValue }) => setValue(undefined),
      render: ({ c, value, setValue }) => {
        const v = (value as string[] | undefined) ?? [];
        const set = (id: string) => {
          const n = toggle(v, id);
          setValue(n.length ? n : undefined);
        };
        return [...marksConfig(c).statuses.map(s => chip(v.includes(s.id), s.name, () => set(s.id), s.id)), chip(v.includes('__none'), 'No status', () => set('__none'), '__none')];
      },
      test: (p, c, value) => {
        const v = value as string[];
        const st = markOf(c, p.id).status;
        return v.includes(st ?? '__none') || (!st && v.includes('__none'));
      },
    },
    {
      id: 'stars',
      label: 'Relevance',
      order: 13,
      active: ({ value }) => (value ? 1 : 0),
      clear: ({ setValue }) => setValue(undefined),
      render: ({ value, setValue }) => [1, 2, 3, 4, 5].map(n => chip(value === n, n === 5 ? '★★★★★' : `${'★'.repeat(n)} or more`, () => setValue(value === n ? undefined : n), String(n))),
      test: (p, c, value) => (markOf(c, p.id).stars ?? 0) >= Number(value),
    },
    {
      id: 'flags',
      label: 'Flags',
      order: 14,
      active: ({ value }) => ((value as string[] | undefined)?.length ?? 0),
      clear: ({ setValue }) => setValue(undefined),
      render: ({ c, value, setValue }) => {
        const v = (value as string[] | undefined) ?? [];
        return marksConfig(c).flags.map(f =>
          chip(v.includes(f.id), f.name, () => {
            const n = toggle(v, f.id);
            setValue(n.length ? n : undefined);
          }, f.id),
        );
      },
      test: (p, c, value) => (value as string[]).some(f => (markOf(c, p.id).flags ?? []).includes(f)),
    },
  ],
  layoutSections: [{ id: 'marks', order: 12, component: MarksSettings }],
};
