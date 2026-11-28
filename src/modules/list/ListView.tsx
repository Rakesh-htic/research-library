import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DbSession } from '../../core/sync';
import { autoTagNames, colDefs, colVal, isAdded, noteText, paperLink, paperRef, tagDefs, type ColDef, type Paper } from '../../core/model';
import { buildIndex } from './searchIndex';
import { activeFilterCount, filterPapers, sortPapers, yearsOf, type ColOp } from './filters';
import { addTagOps, dbSettings, deleteForGoodOps, tickOps, untickOps } from './ops';
import { buildTsv } from './tsv';
import { toggle, useList } from './store';
import { TagCell } from './TagCell';
import { allModules } from '../registry';
import { Button } from '../../ui/ui';
import { makeSamplePapers } from '../sample/sample';
import { RichText } from '../../rich/RichText';
import { useEditor } from '../editor/store';
import '../editor/editor.css';
import { TemplateCell } from '../columns/TemplateCell';
import { ValueInput } from '../columns/ValueInput';
import { newChoiceOps, setValOps } from '../columns/ops';
import '../columns/columns.css';
import './list.css';

const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'];
const COL_OPS: { v: ColOp; l: string }[] = [
  { v: 'filled', l: 'is filled' },
  { v: 'empty', l: 'is empty' },
  { v: 'contains', l: 'contains' },
  { v: 'eq', l: 'equals' },
  { v: 'gt', l: '>' },
  { v: 'lt', l: '<' },
];

export function ListView({ session, view }: { session: DbSession; view: 'list' | 'out' }) {
  const c = session.engine.collections;
  const rev = session.rev;
  const readOnly = session.engine.readOnly;
  const { q, filters: f, sort, page, setFilters, clearFilters, sortBy, setPage, setShown } = useList();
  const [msg, setMsg] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [arm, setArm] = useState<string | null>(null);

  const mods = allModules();
  const extraSearch = useMemo(() => mods.flatMap(m => m.searchFields ?? []), [mods]);
  const extraFilters = useMemo(() => mods.flatMap(m => (m.filters ?? []).map(x => x.test)), [mods]);
  const badges = useMemo(() => mods.flatMap(m => m.rowBadges ?? []), [mods]);

  // rebuild the search index whenever the data changes (session.rev)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const idx = useMemo(() => buildIndex(c, extraSearch), [rev, c, extraSearch]);
  const shown = useMemo(() => sortPapers(filterPapers(idx, c, view, q, f, extraFilters), c, sort), [idx, c, view, q, f, sort, extraFilters]);
  useEffect(() => setShown(shown.map(i => i.p.id)), [shown, setShown]);

  const size = dbSettings(c).rowsPerPage;
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const pg = Math.min(page, pages - 1);
  const rows = shown.slice(pg * size, pg * size + size);
  const cols = colDefs(c).filter(d => !d.hidden);
  const tags = tagDefs(c);
  const autos = autoTagNames(c);
  const years = useMemo(() => yearsOf(idx), [idx]);
  const kinds = useMemo(() => KINDS.filter(k => idx.some(i => i.p.kind === k)), [idx]);
  const autoIdx = Object.keys(autos).map(Number);
  const allCols = colDefs(c);
  const addedCount = idx.filter(i => isAdded(i.p)).length;
  const nFilters = activeFilterCount(f);

  const flash = (t: string) => {
    setMsg(t);
    window.setTimeout(() => setMsg(m => (m === t ? '' : m)), 4000);
  };
  const apply = (ops: Parameters<typeof session.engine.apply>[0], label?: string) => {
    if (!ops.length) return;
    session.engine.apply(ops, label ? { label } : {});
  };

  if (!Object.keys(c.papers ?? {}).length && view === 'list')
    return (
      <div className="list-empty">
        <h2>No papers yet</h2>
        <p>Use <b>+ Add paper</b> (DOI, arXiv ID or title). Import arrives in Phase 8.</p>
        {!readOnly && (
          <Button variant="primary" onClick={() => session.engine.apply(makeSamplePapers(), { by: 'import', label: 'Sample papers' })}>
            Load 50 sample papers
          </Button>
        )}
        <p className="muted small">Made-up papers to try the app. Undo removes them.</p>
      </div>
    );

  return (
    <div className="list">
      <datalist id="rl-tag-names">
        {tags.map(t => (
          <option key={t.id} value={t.name} />
        ))}
      </datalist>

      <section className="filters" aria-label="Filters">
        {tags.length > 0 && (
          <div className="fgroup">
            <span className="flab">My tags</span>
            {tags.map(t => (
              <button key={t.id} type="button" className="chip" aria-pressed={f.my.includes(t.id)} onClick={() => setFilters({ my: toggle(f.my, t.id) })}>
                <span className="dot" style={{ background: `var(--tag-${t.color}-fg)` }} />
                {t.name}
              </button>
            ))}
            <button type="button" className="chip" aria-pressed={f.my.includes('__none')} onClick={() => setFilters({ my: toggle(f.my, '__none') })}>
              No tags
            </button>
          </div>
        )}
        <div className="fgroup">
          <span className="flab">My notes</span>
          {(['all', 'has', 'none'] as const).map(v => (
            <button key={v} type="button" className="chip" aria-pressed={f.notes === v} onClick={() => setFilters({ notes: v })}>
              {v === 'all' ? 'All' : v === 'has' ? 'With notes' : 'No notes yet'}
            </button>
          ))}
        </div>
        {allCols.length > 0 && (
          <div className="fgroup">
            <span className="flab">My columns</span>
            <select className="select fsel" aria-label="Filter by column" value={f.col.id} onChange={e => setFilters({ col: { ...f.col, id: e.target.value } })}>
              <option value="">Any column…</option>
              {allCols.map(d => (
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
          </div>
        )}
        {autoIdx.length > 0 && (
          <div className="fgroup">
            <span className="flab">Auto tags shown</span>
            {autoIdx.map(i => (
              <button key={i} type="button" className={`chip${f.autoOff.includes(i) ? ' off' : ''}`} aria-pressed={!f.autoOff.includes(i)} onClick={() => setFilters({ autoOff: toggle(f.autoOff, i) })}>
                {autos[i]}
              </button>
            ))}
          </div>
        )}
        <div className="fgroup">
          <span className="flab">Year</span>
          {years.map(y => (
            <button key={y} type="button" className={`chip${f.yearOff.includes(y) ? ' off' : ''}`} aria-pressed={!f.yearOff.includes(y)} onClick={() => setFilters({ yearOff: toggle(f.yearOff, y) })}>
              {y}
            </button>
          ))}
        </div>
        <div className="fgroup">
          <span className="flab">Kind</span>
          {kinds.map(k => (
            <button key={k} type="button" className={`chip${f.kindOff.includes(k) ? ' off' : ''}`} aria-pressed={!f.kindOff.includes(k)} onClick={() => setFilters({ kindOff: toggle(f.kindOff, k) })}>
              {k}
            </button>
          ))}
          {addedCount > 0 && (
            <button type="button" className="chip" aria-pressed={f.addedOnly} onClick={() => setFilters({ addedOnly: !f.addedOnly })}>
              Added by me ({addedCount})
            </button>
          )}
          {nFilters > 0 && (
            <button type="button" className="linkbtn" onClick={clearFilters}>
              Clear filters ({nFilters})
            </button>
          )}
        </div>
      </section>

      <section className="bulk" aria-label="Actions on shown papers">
        <span className="count" data-testid="shown-count">
          {shown.length.toLocaleString()} shown
        </span>
        <Button
          size="sm"
          onClick={() =>
            void navigator.clipboard
              .writeText(buildTsv(c, shown.map(i => i.p)))
              .then(() => flash(`Copied ${shown.length} rows (TSV).`))
              .catch(() => flash('Copy failed: allow clipboard access.'))
          }
        >
          Copy shown rows (TSV)
        </Button>
        {!readOnly && view === 'list' && (
          <Button size="sm" disabled={!rows.length} onClick={() => (apply(tickOps(c, rows.map(r => r.p.id)), 'Tick page'), flash(`${rows.length} moved to Not required.`))}>
            Tick all on this page
          </Button>
        )}
        {!readOnly && tags.length > 0 && (
          <span className="bulk-tag">
            <select className="select fsel" aria-label="Tag to add to this page" value={bulkTag} onChange={e => setBulkTag(e.target.value)}>
              <option value="">Tag this page…</option>
              {tags.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={!bulkTag}
              onClick={() => {
                const t = tags.find(x => x.id === bulkTag);
                apply(addTagOps(c, rows.map(r => r.p.id), bulkTag), `Tag page “${t?.name}”`);
                flash(`Added “${t?.name}” to ${rows.length} papers.`);
              }}
            >
              Add to all shown
            </Button>
          </span>
        )}
        <span className="note" role="status">
          {msg}
        </span>
      </section>

      <div className="table-wrap">
        <table className="ptable">
          <thead>
            <tr>
              <th className="c-tick" title="Tick = not required">
                {view === 'out' ? 'Back' : 'Not req.'}
              </th>
              <th className="c-n">#</th>
              {sortTh('date', 'Date')}
              {sortTh('title', 'Title')}
              {sortTh('venue', 'Venue')}
              {sortTh('ref', 'DOI / arXiv / ID')}
              <th>Tags</th>
              {cols.map(d => (
                <Fragment key={d.id}>{sortTh('c:' + d.id, d.name)}</Fragment>
              ))}
              <th className="c-notes">My notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                renderRow({
                  p: r.p,
                  n: pg * size + i + 1,
                  session,
                  view,
                  cols,
                  readOnly,
                  badges: badges.map(b => <span key={b.id}>{b.render(r.p, { session, view })}</span>),
                  arm,
                  setArm,
                  onTick: checked => apply(checked ? tickOps(c, [r.p.id]) : untickOps(c, [r.p.id])),
                })
              ))
            ) : (
              <tr>
                <td colSpan={8 + cols.length} className="empty">
                  {view === 'out' ? 'Nothing ticked yet. Tick papers in the List and they appear here.' : 'No papers match. Clear the search or turn a chip back on.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <nav className="pager" aria-label="Pages">
        <Button size="sm" variant="ghost" disabled={pg === 0} onClick={() => setPage(pg - 1)}>
          ← Prev
        </Button>
        <span>
          Page {pg + 1} of {pages}
        </span>
        <Button size="sm" variant="ghost" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>
          Next →
        </Button>
      </nav>
    </div>
  );

  function sortTh(k: string, label: string) {
    const on = sort.key === k;
    return (
      <th className="sortable" aria-sort={on ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none'}>
        <button type="button" onClick={() => sortBy(k)}>
          {label}
          {on ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}
        </button>
      </th>
    );
  }

  function renderRow(props: {
    p: Paper;
    n: number;
    session: DbSession;
    view: 'list' | 'out';
    cols: ColDef[];
    readOnly: boolean;
    badges: ReactNode[];
    arm: string | null;
    setArm: (s: string | null) => void;
    onTick: (checked: boolean) => void;
  }) {
    const { p } = props;
    const link = paperLink(p);
    const note = noteText(c, p.id);
    const added = isAdded(p);
    return (
      <tr key={p.id} className={props.view === 'out' ? 'is-out' : ''}>
        <td className="c-tick">
          <input type="checkbox" aria-label={`Not required: ${p.title}`} checked={props.view === 'out'} disabled={props.readOnly} onChange={e => props.onTick(e.target.checked)} />
        </td>
        <td className="c-n">{props.n}</td>
        <td className="c-date">{p.date}</td>
        <td className="c-title">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer">
              {p.title}
            </a>
          ) : (
            p.title
          )}
          <div className="meta">
            <span>{p.kind}</span>
            {added && (
              <span className="pill-added" title={['Added by you' + (p.addedAt ? ' on ' + p.addedAt.slice(0, 10) : ''), p.source && 'from ' + p.source, p.authors.slice(0, 6).join(', ') + (p.authors.length > 6 ? ' …' : '')].filter(Boolean).join(' · ')}>
                added
              </span>
            )}
            {props.badges}
            {props.view === 'out' && added && !props.readOnly && (
              <button
                type="button"
                className="linkbtn danger"
                onClick={() => {
                  if (props.arm !== p.id) {
                    props.setArm(p.id);
                    window.setTimeout(() => props.setArm(null), 4000);
                    return;
                  }
                  props.setArm(null);
                  apply(deleteForGoodOps(c, p.id), 'Delete for good');
                }}
              >
                {props.arm === p.id ? 'Click again to delete for good' : 'Delete for good'}
              </button>
            )}
          </div>
        </td>
        <td className="c-venue">{p.venue || '—'}</td>
        <td className="c-ref">{paperRef(p)}</td>
        <td className="c-tags">
          <TagCell p={p} session={props.session} readOnly={props.readOnly} />
        </td>
        {props.cols.map(d => (
          <td key={d.id} className="c-col">
            {d.type === 'text' ? (
              <RichCell pid={p.id} field={d.id} text={String(colVal(c, p.id, d.id) ?? '')} readOnly={props.readOnly} />
            ) : d.type === 'template' ? (
              <TemplateCell session={props.session} pid={p.id} def={d} where="t" />
            ) : (
              <ValueInput
                type={d.type}
                options={d.options}
                value={colVal(c, p.id, d.id)}
                label={`${d.name}: ${p.title}`}
                readOnly={props.readOnly}
                onCommit={v => apply(setValOps(session.engine.collections, p.id, d.id, v))}
                onNewChoice={v => apply(newChoiceOps(session.engine.collections, p.id, d.id, v), 'New choice')}
              />
            )}
          </td>
        ))}
        <td className="c-notes">
          <RichCell pid={p.id} field="n" text={note} readOnly={props.readOnly} />
        </td>
      </tr>
    );
  }
}

/** Rendered Markdown + LaTeX; click to open the editor on this field; "Show all" for long text. */
function RichCell({ pid, field, text, readOnly }: { pid: string; field: string; text: string; readOnly: boolean }) {
  const [all, setAll] = useState(false);
  const openEd = () => useEditor.getState().open(pid, field);
  if (!text.trim())
    return readOnly ? (
      <span className="muted small">—</span>
    ) : (
      <button type="button" className="rcell rcell-empty linkish" onClick={openEd}>
        + Write
      </button>
    );
  const long = text.length > 280 || text.split('\n').length > 6;
  return (
    <div>
      <div
        className="rcell"
        role="button"
        tabIndex={0}
        title="Click to edit"
        onClick={e => !(e.target as HTMLElement).closest('a') && openEd()}
        onKeyDown={e => e.key === 'Enter' && openEd()}
      >
        <div className={all || !long ? '' : 'clamp'}>
          <RichText text={text} cacheKey={`${pid}::${field}`} />
        </div>
      </div>
      {long && (
        <button type="button" className="linkbtn" onClick={() => setAll(!all)}>
          {all ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}
