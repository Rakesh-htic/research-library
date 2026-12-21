import { Bookmark, Ico, Trash2 } from '../../ui/icons';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DbSession } from '../../core/sync';
import type { Collections } from '../../core/schemas';
import { colDefs, colVal, noteText, paperLink, paperRef, tagDefs, type ColDef, type Paper } from '../../core/model';
import { buildIndex } from './searchIndex';
import { filterPapers, sortPapers } from './filters';
import { FilterBar, filterGroups } from './FilterBar';
import { addTagOps, dbSettings, deletePapersOps } from './ops';
import { buildTsv } from './tsv';
import { paperHref, plainClick } from '../../router';
import { MIN_W, hiddenCols, setWidthOps, widthsOf } from './colWidths';
import { useList } from './store';
import { TagCell } from './TagCell';
import { allModules, moduleListAside, moduleListColumns, moduleListButtons, moduleListPanels } from '../registry';
import { useDetails } from '../details/store';
import { headerStats } from '../../core/stats';
import { activeFilterCount, type ListFilters } from './filters';
import { saveViewOps, savedViews } from './views';
import { Popover } from '../../ui/ui';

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

export function ListView({ session, dbId }: { session: DbSession; dbId: string }) {
  const view = 'list';
  const c = session.engine.collections;
  const rev = session.rev;
  const readOnly = session.engine.readOnly;
  const { q, filters: f, sort, page, setFilters, sortBy, setPage, setShown, activeView } = useList();
  const openPid = useDetails(s => s.pid);
  const [msg, setMsg] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [canUndo, setCanUndo] = useState(false);
  const [draftW, setDraftW] = useState<Record<string, number>>({});

  const mods = allModules();
  const extraSearch = useMemo(() => mods.flatMap(m => m.searchFields ?? []), [mods]);
  const extraSort = useMemo(() => Object.fromEntries(moduleListColumns().flatMap(m => (m.sortValue ? [['m:' + m.id, m.sortValue]] : []))), []);
  const extraFilters = useMemo(
    () => [
      ...mods.flatMap(m => (m.filters ?? []).map(x => x.test)),
      ...filterGroups().flatMap(g => (g.test && f.ext[g.id] !== undefined ? [(p: Paper, cc: Collections) => g.test!(p, cc, f.ext[g.id])] : [])),
    ],
    [mods, f.ext],
  );
  const badges = useMemo(() => mods.flatMap(m => m.rowBadges ?? []), [mods]);

  // rebuild the search index whenever the data changes (session.rev)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const idx = useMemo(() => buildIndex(c, extraSearch), [rev, c, extraSearch]);
  const shown = useMemo(() => sortPapers(filterPapers(idx, c, view, q, f, extraFilters), c, sort, extraSort), [idx, c, view, q, f, sort, extraFilters, extraSort]);
  useEffect(() => setShown(shown.map(i => i.p.id)), [shown, setShown]);

  const size = dbSettings(c).rowsPerPage;
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const pg = Math.min(page, pages - 1);
  const rows = shown.slice(pg * size, pg * size + size);
  const cols = colDefs(c).filter(d => !d.hidden);
  const mcols = moduleListColumns().filter(m => !hiddenCols(c).has('m:' + m.id));
  const widths = widthsOf(c, cols, draftW, moduleListColumns().map(m => ({ key: 'm:' + m.id, width: m.width })));
  const hid = hiddenCols(c);
  const show = (k: string) => !hid.has(k);
  const tags = tagDefs(c);

  const flash = (t: string, undoable = false) => {
    setMsg(t);
    setCanUndo(undoable);
    window.setTimeout(() => setMsg(m => (m === t ? '' : m)), undoable ? 8000 : 4000);
  };
  // selection: only papers that still exist and are shown
  const shownIds = useMemo(() => new Set(shown.map(i => i.p.id)), [shown]);
  const picked = [...sel].filter(id => shownIds.has(id));
  const pageIds = rows.map(r => r.p.id);
  const allOnPage = pageIds.length > 0 && pageIds.every(id => sel.has(id));
  const pick = (ids: string[], on: boolean) =>
    setSel(s => {
      const n = new Set(s);
      ids.forEach(id => (on ? n.add(id) : n.delete(id)));
      return n;
    });
  const del = (ids: string[]) => {
    if (!ids.length) return;
    const t = ids.length === 1 ? `“${c.papers?.[ids[0]!]?.title ?? ''}”` : `${ids.length} papers`;
    apply(deletePapersOps(c, ids), ids.length === 1 ? 'Delete paper' : `Delete ${ids.length} papers`);
    pick(ids, false);
    flash(`Deleted ${t.length > 60 ? t.slice(0, 58) + '…”' : t}. In Trash for 30 days.`, true);
  };
  const apply = (ops: Parameters<typeof session.engine.apply>[0], label?: string) => {
    if (!ops.length) return;
    session.engine.apply(ops, label ? { label } : {});
  };

  if (!Object.keys(c.papers ?? {}).length && view === 'list')
    return (
      <div className="list-empty">
        <h2>No papers yet</h2>
        <p>Use <b>+ Add paper</b> (DOI, arXiv ID or title). or <b>Import</b> on Home.</p>
        {!readOnly && (
          <Button variant="primary" onClick={() => session.engine.apply(makeSamplePapers(), { by: 'import', label: 'Sample papers' })}>
            Load 50 sample papers
          </Button>
        )}
        <p className="muted small">Made-up papers to try the app. Undo removes them.</p>
      </div>
    );

  const hs = headerStats(c);
  const views = savedViews(c);
  const viewName = views.find(v => v.id === activeView)?.name ?? 'All papers';
  const canSave = !readOnly && (q.trim() !== '' || activeFilterCount(f) > 0 || Object.values(f.ext).some(v => v !== undefined)) && !activeView;
  const aside = moduleListAside().map(a => <Fragment key={a.id}>{a.render({ session, dbId })}</Fragment>);
  return (
    <div className="list-layout">
    <div className="list">
      <header className="list-head">
        <div>
          <h1>{viewName}</h1>
          <p className="list-sub" data-testid="list-sub">
            {hs.inList.toLocaleString()} papers · {hs.tagged.toLocaleString()} tagged · {hs.withNotes.toLocaleString()} with notes
          </p>
        </div>
        {canSave && <SaveView session={session} q={q} f={f} />}
      </header>
      <datalist id="rl-tag-names">
        {tags.map(t => (
          <option key={t.id} value={t.name} />
        ))}
      </datalist>

      {moduleListPanels().map(m => (
        <Fragment key={m.id}>{m.render({ session, dbId })}</Fragment>
      ))}

      <FilterBar c={c} idx={idx} f={f} setFilters={setFilters} apply={(ops, label) => apply(ops, label)} readOnly={readOnly} />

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
        {moduleListButtons().map(b => (
          <span key={b.id}>{b.render({ session, dbId, selected: picked, clearSelection: () => setSel(new Set()) })}</span>
        ))}
        {!readOnly && picked.length > 0 && (
          <>
            <Button size="sm" variant="danger" onClick={() => del(picked)}>
              Delete selected ({picked.length})
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>
              Clear selection
            </Button>
          </>
        )}
        {!readOnly && tags.length > 0 && (
          <span className="bulk-tag">
            <select className="select fsel" aria-label="Tag to add to this page" value={bulkTag} onChange={e => setBulkTag(e.target.value)}>
              <option value="">{picked.length ? 'Tag selected…' : 'Tag this page…'}</option>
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
                const ids = picked.length ? picked : rows.map(r => r.p.id);
                apply(addTagOps(c, ids, bulkTag), `Tag ${picked.length ? 'selected' : 'page'} “${t?.name}”`);
                flash(`Added “${t?.name}” to ${ids.length} papers.`);
              }}
            >
              {picked.length ? `Add to selected (${picked.length})` : 'Add to all shown'}
            </Button>
          </span>
        )}
        <span className="note" role="status">
          {msg}
          {msg && canUndo && (
            <button type="button" className="linkbtn undo-btn" onClick={() => (session.engine.undo(), setMsg(''))}>
              Undo
            </button>
          )}
        </span>
      </section>

      <div className="table-wrap">
        <table className="ptable" style={{ width: widths.reduce((a, [, w]) => a + w, 0) }}>
          <colgroup>
            {widths.map(([k, w]) => (
              <col key={k} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="c-tick">
                <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} disabled={!pageIds.length} onChange={e => pick(pageIds, e.target.checked)} />
              </th>
              {show('n') && <th className="c-n">#</th>}
              {show('date') && sortTh('date', 'Date')}
              {sortTh('title', 'Title')}
              {mcols.map(m => (
                <Fragment key={m.id}>{sortTh('m:' + m.id, m.label)}</Fragment>
              ))}
              {show('venue') && sortTh('venue', 'Venue')}
              {show('ref') && sortTh('ref', 'DOI / arXiv / ID')}
              {show('tags') && (
                <th className="rz-th">
                  Tags{grip('tags', 'Tags')}
                </th>
              )}
              {cols.map(d => (
                <Fragment key={d.id}>{sortTh('c:' + d.id, d.name)}</Fragment>
              ))}
              {show('notes') && (
                <th className="c-notes rz-th">
                  My notes{grip('notes', 'My notes')}
                </th>
              )}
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
                  selected: sel.has(r.p.id),
                  onSelect: on => pick([r.p.id], on),
                  onDelete: () => del([r.p.id]),
                })
              ))
            ) : (
              <tr>
                <td colSpan={widths.length} className="empty">
                  No papers match. Clear the search or turn a filter off.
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
    {aside}
    </div>
  );

  function sortTh(k: string, label: string) {
    const on = sort.key === k;
    return (
      <th className="sortable rz-th" aria-sort={on ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none'}>
        <button type="button" onClick={() => sortBy(k)}>
          {label}
          {on ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}
        </button>
        {grip(k, label)}
      </th>
    );
  }

  /** Drag handle on the right edge of a header: live width while dragging, saved (synced) on release. */
  function grip(key: string, label: string) {
    const cur = widths.find(([k]) => k === key)?.[1] ?? 100;
    return (
      <span
        className="col-grip"
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={cur}
        aria-valuemin={MIN_W}
        aria-valuemax={2000}
        aria-label={`Resize ${label} (double-click resets)`}
        tabIndex={readOnly ? -1 : 0}
        onPointerDown={e => {
          if (readOnly) return;
          e.preventDefault();
          const x0 = e.clientX;
          let w = cur;
          const move = (ev: PointerEvent) => {
            w = cur + ev.clientX - x0;
            setDraftW(d => ({ ...d, [key]: w }));
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            if (Math.round(w) !== cur) apply(setWidthOps(session.engine.collections, key, w), 'Column width');
            setDraftW(d => {
              const n = { ...d };
              delete n[key];
              return n;
            });
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
        onDoubleClick={() => !readOnly && apply(setWidthOps(session.engine.collections, key, null), 'Reset column width')}
        onKeyDown={e => {
          if (readOnly || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
          e.preventDefault();
          apply(setWidthOps(session.engine.collections, key, cur + (e.key === 'ArrowRight' ? 20 : -20)), 'Column width');
        }}
      />
    );
  }

  function renderRow(props: {
    p: Paper;
    n: number;
    session: DbSession;
    view: string;
    cols: ColDef[];
    readOnly: boolean;
    badges: ReactNode[];
    selected: boolean;
    onSelect: (on: boolean) => void;
    onDelete: () => void;
  }) {
    const { p } = props;
    const link = paperLink(p);
    const note = noteText(c, p.id);
    return (
      <tr key={p.id} data-pid={p.id} className={[props.selected ? 'is-sel' : '', openPid === p.id ? 'is-open' : ''].filter(Boolean).join(' ') || undefined}>
        <td className="c-tick">
          <input type="checkbox" aria-label={`Select: ${p.title}`} checked={props.selected} onChange={e => props.onSelect(e.target.checked)} />
          {!props.readOnly && (
            <button type="button" className="row-del" aria-label={`Delete: ${p.title}`} title="Delete (Undo brings it back; Trash keeps it 30 days)" onClick={props.onDelete}>
              <Ico icon={Trash2} size={15} />
            </button>
          )}
        </td>
        {show('n') && <td className="c-n">{props.n}</td>}
        {show('date') && <td className="c-date">{p.date}</td>}
        <td className="c-title">
          {/* click: open the paper here · Ctrl / middle-click: the paper in a new tab · ↗ in the ID column: online */}
          <a
            className="ptitle"
            href={paperHref(dbId, p.id)}
            title="Show details (Ctrl+click: new tab)"
            onClick={e => {
              if (!plainClick(e)) return;
              e.preventDefault();
              useDetails.getState().open(p.id);
            }}
          >
            {p.title}
          </a>
          <div className="meta">
            <span>{p.kind}</span>
            {props.badges}
          </div>
        </td>
        {mcols.map(m => (
          <td key={m.id} className={`c-m c-m-${m.id}`}>
            {m.render(p, { session })}
          </td>
        ))}
        {show('venue') && <td className="c-venue">{p.venue || '—'}</td>}
        {show('ref') && (
          <td className="c-ref">
            {paperRef(p)}
            {link && (
              <a className="ext" href={link} target="_blank" rel="noopener noreferrer" aria-label={`Open online: ${p.title}`} title="Open online (publisher / arXiv)">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
              </a>
            )}
          </td>
        )}
        {show('tags') && (
          <td className="c-tags">
            <TagCell p={p} session={props.session} readOnly={props.readOnly} />
          </td>
        )}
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
        {show('notes') && (
          <td className="c-notes">
            <RichCell pid={p.id} field="n" text={note} readOnly={props.readOnly} />
          </td>
        )}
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

/** "Save view": name the current search + filters; it appears in the sidebar. */
function SaveView({ session, q, f }: { session: DbSession; q: string; f: ListFilters }) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  const save = () => {
    if (!name.trim()) return;
    const r = saveViewOps(session.engine.collections, name, q, f);
    session.engine.apply(r.ops, { label: `Save view “${name.trim()}”` });
    useList.getState().applyView(r.id, q, f);
    setName('');
    setOpen(false);
  };
  return (
    <Popover
      label="Save view"
      align="end"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm">
          <Ico icon={Bookmark} /> Save view
        </Button>
      }
    >
      <form
        className="saveview"
        onSubmit={e => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field" style={{ margin: 0 }}>
          <span>Name this view (search + filters)</span>
          <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Must cite, 2023+" maxLength={60} />
        </label>
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          Save
        </Button>
      </form>
    </Popover>
  );
}
