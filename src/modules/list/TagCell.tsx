import { chipStyle, type Color } from '../../ui/colors';
import { useState } from 'react';
import type { DbSession } from '../../core/sync';
import { autoTagNames, type Paper } from '../../core/model';
import { addTagOps, ensureTagOps, orderedPaperTags, removeTagCleanOps } from './ops';

export function TagChip({ name, color, onRemove }: { name: string; color: Color; onRemove?: () => void }) {
  return (
    <span className="tag" style={chipStyle(color)}>
      {name}
      {onRemove && (
        <button type="button" aria-label={`Remove tag ${name}`} onClick={onRemove}>
          ×
        </button>
      )}
    </span>
  );
}

/** My tags (× to remove, + Tag to add/create) and the auto tags of one paper. */
export function TagCell({ p, session, readOnly }: { p: Paper; session: DbSession; readOnly: boolean }) {
  const c = session.engine.collections;
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState('');
  const autos = autoTagNames(c);
  const commit = () => {
    const name = v.trim();
    setAdding(false);
    setV('');
    if (!name) return;
    const t = ensureTagOps(c, name);
    if (!t.id) return;
    const ops = [...t.ops];
    // ops must see the new tagdef too: addTagOps only reads papertags
    ops.push(...addTagOps(c, [p.id], t.id));
    if (ops.length) session.engine.apply(ops, { label: `Tag “${name}”` });
  };
  return (
    <div className="tagcell">
      {orderedPaperTags(c, p.id).map(tid => {
        const d = c.tagdefs?.[tid];
        if (!d) return null;
        return (
          <TagChip
            key={tid}
            name={String(d.name)}
            color={(d.color as Color) ?? 0}
            {...(readOnly ? {} : { onRemove: () => session.engine.apply(removeTagCleanOps(c, p.id, tid), { label: `Remove tag “${String(d.name)}”` }) })}
          />
        );
      })}
      {p.autoTags.map(i =>
        autos[i] ? (
          <span key={'a' + i} className="tag tag-auto" title="Auto tag">
            {autos[i]}
          </span>
        ) : null,
      )}
      {!readOnly &&
        (adding ? (
          <input
            className="input tag-input"
            autoFocus
            list="rl-tag-names"
            maxLength={40}
            placeholder="Tag, Enter"
            aria-label="Add a tag"
            value={v}
            onChange={e => setV(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                setAdding(false);
                setV('');
              }
            }}
            onBlur={commit}
          />
        ) : (
          <button type="button" className="tag-add" onClick={() => setAdding(true)}>
            + Tag
          </button>
        ))}
    </div>
  );
}
