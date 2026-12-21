// Filter bar of the list page: pinned groups on the page, the rest behind one "Filter" button.
// Which groups are pinned is an app setting (registry.settings.pinnedFilters), set here or in Settings.
import { Ico, X } from '../../ui/icons';
import { useMemo } from 'react';
import { useApp } from '../../state/app';
import { Popover } from '../../ui/ui';
import { allModules } from '../registry';
import type { FilterGroupCtx, FilterGroupDef } from '../types';
import { BUILTIN_FILTER_GROUPS } from './filterGroups';
import { useList } from './store';

export function filterGroups(): FilterGroupDef[] {
  return [...BUILTIN_FILTER_GROUPS, ...allModules().flatMap(m => m.filterGroups ?? [])].sort((a, b) => a.order - b.order);
}

/** Pinned group ids: the saved choice, else each group's default. */
export function usePinned(): [Set<string>, (id: string, on: boolean) => void] {
  const saved = useApp(s => s.registry?.settings?.pinnedFilters) as string[] | undefined;
  const library = useApp(s => s.library);
  const pinned = useMemo(() => new Set(saved ?? filterGroups().filter(g => g.pinned).map(g => g.id)), [saved]);
  const set = (id: string, on: boolean) => {
    const next = new Set(pinned);
    if (on) next.add(id);
    else next.delete(id);
    void library?.setSetting('pinnedFilters', [...next]);
  };
  return [pinned, set];
}

type BarProps = Omit<FilterGroupCtx, 'value' | 'setValue'>;

export function FilterBar(props: BarProps) {
  const [pinned, setPin] = usePinned();
  const ctxOf = (g: FilterGroupDef): FilterGroupCtx => ({
    ...props,
    value: props.f.ext[g.id],
    // read the latest ext (Clear filters calls several groups in a row)
    setValue: v => props.setFilters({ ext: { ...useList.getState().filters.ext, [g.id]: v } }),
  });
  const groups = filterGroups().filter(g => g.available?.(ctxOf(g)) ?? true);
  const onPage = groups.filter(g => pinned.has(g.id));
  const inPanel = groups.filter(g => !pinned.has(g.id));
  const total = groups.reduce((n, g) => n + g.active(ctxOf(g)), 0);
  const hidden = inPanel.filter(g => g.active(ctxOf(g)) > 0);
  const hiddenCount = hidden.reduce((n, g) => n + g.active(ctxOf(g)), 0);
  const clearAll = () => groups.forEach(g => g.clear(ctxOf(g)));

  return (
    <section className="filters" aria-label="Filters">
      {onPage.map(g => (
        <div key={g.id} className="fgroup" data-group={g.id}>
          <span className="flab">{g.label}</span>
          {g.render(ctxOf(g))}
        </div>
      ))}
      <div className="fgroup fbar">
        {inPanel.length > 0 && (
          <Popover
            label="More filters"
            trigger={
              <button type="button" className="chip fbtn" aria-label={`Filter${hiddenCount ? ` (${hiddenCount} on)` : ''}`}>
                Filter ▾{hiddenCount > 0 && <span className="fbadge">{hiddenCount}</span>}
              </button>
            }
          >
            <div className="fpanel">
              {inPanel.map(g => (
                <div key={g.id} className="fpgroup" data-group={g.id}>
                  <div className="fphead">
                    <span className="flab">{g.label}</span>
                    <button type="button" className="linkbtn small" onClick={() => setPin(g.id, true)} aria-label={`Pin ${g.label} to the list page`}>
                      Pin
                    </button>
                  </div>
                  <div className="fgroup">{g.render(ctxOf(g))}</div>
                </div>
              ))}
            </div>
          </Popover>
        )}
        {hidden.map(g => (
          <button key={g.id} type="button" className="chip fon" onClick={() => g.clear(ctxOf(g))} aria-label={`Clear ${g.label} filter`}>
            {g.label} ({g.active(ctxOf(g))}) <Ico icon={X} size={13} />
          </button>
        ))}
        {total > 0 && (
          <button type="button" className="linkbtn" onClick={clearAll}>
            Clear filters ({total})
          </button>
        )}
      </div>
    </section>
  );
}

/** Settings → List filters: tick the groups shown on the list page. */
export function PinSettings() {
  const [pinned, setPin] = usePinned();
  return (
    <section className="set-card">
      <h2>List filters</h2>
      <p className="muted small">Ticked = always on the list page. The rest sit under Filter ▾. All databases.</p>
      <div className="set-row small">
        {filterGroups().map(g => (
          <label key={g.id}>
            <input type="checkbox" checked={pinned.has(g.id)} onChange={e => setPin(g.id, e.target.checked)} /> {g.label}
          </label>
        ))}
      </div>
    </section>
  );
}
