// Built-in filter groups of the list page. Each group is one entry; modules add more via `filterGroups`.
// Pinned groups show on the page; the rest live in the Filter panel (FilterBar.tsx).
import { autoTagNames, colDefs, isAdded, tagDefs } from '../../core/model';
import type { FilterGroupDef } from '../types';
import { yearsOf, type ColOp } from './filters';
import { toggle } from './store';

const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'];
const COL_OPS: { v: ColOp; l: string }[] = [
  { v: 'filled', l: 'is filled' },
  { v: 'empty', l: 'is empty' },
  { v: 'contains', l: 'contains' },
  { v: 'eq', l: 'equals' },
  { v: 'gt', l: '>' },
  { v: 'lt', l: '<' },
];

export const BUILTIN_FILTER_GROUPS: FilterGroupDef[] = [
  {
    id: 'tags',
    label: 'My tags',
    order: 10,
    pinned: true,
    available: ({ c }) => tagDefs(c).length > 0,
    active: ({ f }) => f.my.length,
    clear: ({ setFilters }) => setFilters({ my: [] }),
    render: ({ c, f, setFilters }) => (
      <>
        {tagDefs(c).map(t => (
          <button key={t.id} type="button" className="chip" aria-pressed={f.my.includes(t.id)} onClick={() => setFilters({ my: toggle(f.my, t.id) })}>
            <span className="dot" style={{ background: `var(--tag-${t.color}-fg)` }} />
            {t.name}
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={f.my.includes('__none')} onClick={() => setFilters({ my: toggle(f.my, '__none') })}>
          No tags
        </button>
      </>
    ),
  },
  {
    id: 'notes',
    label: 'My notes',
    order: 20,
    active: ({ f }) => (f.notes !== 'all' ? 1 : 0),
    clear: ({ setFilters }) => setFilters({ notes: 'all' }),
    render: ({ f, setFilters }) =>
      (['all', 'has', 'none'] as const).map(v => (
        <button key={v} type="button" className="chip" aria-pressed={f.notes === v} onClick={() => setFilters({ notes: v })}>
          {v === 'all' ? 'All' : v === 'has' ? 'With notes' : 'No notes yet'}
        </button>
      )),
  },
  {
    id: 'columns',
    label: 'My columns',
    order: 30,
    available: ({ c }) => colDefs(c).length > 0,
    active: ({ f }) => (f.col.id ? 1 : 0),
    clear: ({ f, setFilters }) => setFilters({ col: { ...f.col, id: '' } }),
    render: ({ c, f, setFilters }) => (
      <>
        <select className="select fsel" aria-label="Filter by column" value={f.col.id} onChange={e => setFilters({ col: { ...f.col, id: e.target.value } })}>
          <option value="">Any column…</option>
          {colDefs(c).map(d => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {f.col.id && (
          <>
            <select className="select fsel" aria-label="Condition" value={f.col.op} onChange={e => setFilters({ col: { ...f.col, op: e.target.value as ColOp } })}>
              {COL_OPS.map(o => (
                <option key={o.v} value={o.v}>
                  {o.l}
                </option>
              ))}
            </select>
            {f.col.op !== 'filled' && f.col.op !== 'empty' && (
              <input className="input fsel" aria-label="Value" placeholder="value" value={f.col.val} onChange={e => setFilters({ col: { ...f.col, val: e.target.value } })} />
            )}
          </>
        )}
      </>
    ),
  },
  {
    id: 'year',
    label: 'Year',
    order: 40,
    active: ({ f }) => f.yearOff.length,
    clear: ({ setFilters }) => setFilters({ yearOff: [] }),
    render: ({ idx, f, setFilters }) =>
      yearsOf(idx).map(y => (
        <button key={y} type="button" className={`chip${f.yearOff.includes(y) ? ' off' : ''}`} aria-pressed={!f.yearOff.includes(y)} onClick={() => setFilters({ yearOff: toggle(f.yearOff, y) })}>
          {y}
        </button>
      )),
  },
  {
    id: 'kind',
    label: 'Type',
    order: 50,
    active: ({ f }) => f.kindOff.length,
    clear: ({ setFilters }) => setFilters({ kindOff: [] }),
    render: ({ idx, f, setFilters }) =>
      KINDS.filter(k => idx.some(i => i.p.kind === k)).map(k => (
        <button key={k} type="button" className={`chip${f.kindOff.includes(k) ? ' off' : ''}`} aria-pressed={!f.kindOff.includes(k)} onClick={() => setFilters({ kindOff: toggle(f.kindOff, k) })}>
          {k}
        </button>
      )),
  },
  {
    id: 'auto',
    label: 'Auto tags',
    order: 60,
    available: ({ c }) => Object.keys(autoTagNames(c)).length > 0,
    active: ({ f }) => f.autoOff.length,
    clear: ({ setFilters }) => setFilters({ autoOff: [] }),
    render: ({ c, f, setFilters }) => {
      const autos = autoTagNames(c);
      return Object.keys(autos)
        .map(Number)
        .map(i => (
          <button key={i} type="button" className={`chip${f.autoOff.includes(i) ? ' off' : ''}`} aria-pressed={!f.autoOff.includes(i)} onClick={() => setFilters({ autoOff: toggle(f.autoOff, i) })}>
            {autos[i]}
          </button>
        ));
    },
  },
  {
    id: 'added',
    label: 'Added by me',
    order: 70,
    available: ({ idx }) => idx.some(i => isAdded(i.p)),
    active: ({ f }) => (f.addedOnly ? 1 : 0),
    clear: ({ setFilters }) => setFilters({ addedOnly: false }),
    render: ({ idx, f, setFilters }) => (
      <button type="button" className="chip" aria-pressed={f.addedOnly} onClick={() => setFilters({ addedOnly: !f.addedOnly })}>
        Added by me ({idx.filter(i => isAdded(i.p)).length})
      </button>
    ),
  },
];
