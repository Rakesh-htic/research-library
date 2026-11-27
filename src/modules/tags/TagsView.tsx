import { useState } from 'react';
import { tagDefs } from '../../core/model';
import { dbHref, navigate } from '../../router';
import { Button } from '../../ui/ui';
import { deleteTagOps, ensureTagOps, recolorTagOps, renameTagOps, tagUsage, NCOL } from '../list/ops';
import { useList } from '../list/store';
import type { ViewProps } from '../types';

/** My tags: create, rename, recolour, usage count, show papers, delete (with confirm). */
export function TagsView({ session, dbId }: ViewProps) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const tags = tagDefs(c);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const run = (fn: () => void) => {
    setErr('');
    try {
      fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="tags-view">
      {!ro && (
        <form
          className="tags-new"
          onSubmit={e => {
            e.preventDefault();
            run(() => {
              const t = ensureTagOps(c, name);
              if (t.ops.length) session.engine.apply(t.ops, { label: 'Create tag' });
              setName('');
            });
          }}
        >
          <input className="input" placeholder="New tag name" aria-label="New tag name" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            Create tag
          </Button>
        </form>
      )}
      {err && <p className="form-error">{err}</p>}
      <table className="ttable">
        <thead>
          <tr>
            <th>Tag</th>
            <th>Colour</th>
            <th>Papers</th>
            <th />
            <th />
          </tr>
        </thead>
        <tbody>
          {tags.length ? (
            tags.map(t => {
              const n = tagUsage(c, t.id);
              return (
                <tr key={t.id}>
                  <td>
                    <input
                      className="input"
                      defaultValue={t.name}
                      key={t.name}
                      aria-label={`Rename tag ${t.name}`}
                      maxLength={40}
                      disabled={ro}
                      onBlur={e => run(() => session.engine.apply(renameTagOps(c, t.id, e.target.value), { label: 'Rename tag' }))}
                      onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                  </td>
                  <td>
                    <div className="swatches" role="radiogroup" aria-label={`Colour of ${t.name}`}>
                      {Array.from({ length: NCOL }, (_, i) => (
                        <button
                          key={i}
                          type="button"
                          role="radio"
                          aria-checked={t.color === i}
                          aria-label={`Colour ${i + 1}`}
                          className="swatch"
                          disabled={ro}
                          style={{ background: `var(--tag-${i}-fg)` }}
                          onClick={() => session.engine.apply(recolorTagOps(c, t.id, i))}
                        />
                      ))}
                    </div>
                  </td>
                  <td>{n}</td>
                  <td>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        useList.getState().clearFilters();
                        useList.getState().setFilters({ my: [t.id] });
                        navigate(dbHref(dbId, 'list'));
                      }}
                    >
                      Show papers
                    </Button>
                  </td>
                  <td>
                    {!ro &&
                      (confirm === t.id ? (
                        <span className="set-row" style={{ margin: 0 }}>
                          <Button size="sm" variant="danger" onClick={() => (session.engine.apply(deleteTagOps(c, t.id), { label: `Delete tag “${t.name}”` }), setConfirm(null))}>
                            Remove from {n} papers
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setConfirm(t.id)}>
                          Delete
                        </Button>
                      ))}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={5} className="muted">
                No tags yet. Create one above, or use + Tag on any paper.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
