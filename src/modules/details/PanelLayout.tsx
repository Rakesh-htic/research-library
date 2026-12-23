// Layout → Paper panel (2.10): templates of the paper panel. Tick to show a section, ↑ ↓ to reorder;
// new template (copy), rename, delete, "Use for all papers".
import { useState } from 'react';
import type { ViewProps } from '../types';
import { Button } from '../../ui/ui';
import { ChevronDown, ChevronUp, Ico } from '../../ui/icons';
import { detailSections } from './DetailsPanel';
import { arrange, copyTemplateOps, deleteTemplateOps, detailsLayout, moveSectionOps, renameTemplateOps, setDefaultTemplateOps, toggleSectionOps } from './layout';

export function PanelLayout({ session }: ViewProps) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const l = detailsLayout(c);
  const [sel, setSel] = useState(l.default);
  const t = l.templates.find(x => x.id === sel) ?? l.templates.find(x => x.id === l.default)!;
  const all = detailSections();
  const rows = arrange(all, t);
  const apply = (ops: ReturnType<typeof toggleSectionOps>, label: string) => ops.length && session.engine.apply(ops, { label });
  const own = Object.values(l.byPaper).filter(x => x === t.id).length;

  return (
    <section className="set-card" aria-label="Paper panel">
      <h2>Paper panel</h2>
      <p className="muted small">What the panel shows when you click a paper, and in what order. Make templates (e.g. “Reading”, “Review”), use one for all papers, or pick one per paper in the panel.</p>

      <div className="pl-tpls" role="tablist" aria-label="Templates">
        {l.templates.map(x => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === t.id} onClick={() => setSel(x.id)}>
            {x.name}
            {x.id === l.default && <span className="pl-def"> · all papers</span>}
          </button>
        ))}
        {!ro && (
          <button
            type="button"
            className="pl-new"
            onClick={() => {
              const r = copyTemplateOps(c, all, t.id, `${t.name} copy`);
              apply(r.ops, 'New panel template');
              setSel(r.id);
            }}
          >
            + New template
          </button>
        )}
      </div>

      <ol className="pl-rows" aria-label={`Sections of ${t.name}`}>
        {rows.map((r, i) => (
          <li key={r.id} className={r.shown ? 'pl-row' : 'pl-row pl-off'}>
            <label>
              <input type="checkbox" checked={r.shown} disabled={ro} onChange={() => apply(toggleSectionOps(c, all, t.id, r.id), `${r.shown ? 'Hide' : 'Show'} ${r.label}`)} /> {r.label}
            </label>
            {!ro && (
              <span className="pl-move">
                <button type="button" className="mini" aria-label={`Move ${r.label} up`} disabled={i === 0} onClick={() => apply(moveSectionOps(c, all, t.id, r.id, -1), `Move ${r.label}`)}>
                  <Ico icon={ChevronUp} size={14} />
                </button>
                <button type="button" className="mini" aria-label={`Move ${r.label} down`} disabled={i === rows.length - 1} onClick={() => apply(moveSectionOps(c, all, t.id, r.id, 1), `Move ${r.label}`)}>
                  <Ico icon={ChevronDown} size={14} />
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>

      {!ro && (
        <div className="set-row pl-actions">
          <input
            className="input"
            aria-label="Template name"
            key={t.id + t.name}
            defaultValue={t.name}
            maxLength={40}
            onBlur={e => e.target.value.trim() !== t.name && apply(renameTemplateOps(c, t.id, e.target.value), 'Rename panel template')}
            onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {(t.id !== l.default || Object.keys(l.byPaper).length > 0) && (
            <Button size="sm" onClick={() => apply(setDefaultTemplateOps(c, t.id), `Panel template “${t.name}” for all papers`)}>
              Use for all papers
            </Button>
          )}
          {l.templates.length > 1 && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                apply(deleteTemplateOps(c, t.id), `Delete panel template “${t.name}”`);
                setSel(l.default === t.id ? (l.templates.find(x => x.id !== t.id)?.id ?? '') : l.default);
              }}
            >
              Delete template
            </Button>
          )}
        </div>
      )}
      {own > 0 && <p className="muted small">{own} paper{own === 1 ? ' uses' : 's use'} this template by choice.</p>}
    </section>
  );
}
