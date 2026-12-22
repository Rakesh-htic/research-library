// Sidebar: your tags (in your order) with counts. Click shows the papers with that tag.
import { dotColor } from '../../ui/colors';
import { useState } from 'react';
import type { DbSession } from '../../core/sync';
import { tagDefs } from '../../core/model';
import { dbHref, navigate } from '../../router';
import { tagUsage } from '../list/ops';
import { useList } from '../list/store';

const FIRST = 12;

export function SideTags({ session, dbId }: { session: DbSession; dbId: string }) {
  const [all, setAll] = useState(false);
  const my = useList(s => s.filters.my);
  const c = session.engine.collections;
  const tags = tagDefs(c);
  if (!tags.length) return null;
  const shown = all ? tags : tags.slice(0, FIRST);
  return (
    <>
      <span className="side-sec-h">Tags</span>
      {shown.map(t => (
        <button
          key={t.id}
          type="button"
          className="side-item"
          aria-current={my.length === 1 && my[0] === t.id ? 'true' : undefined}
          onClick={() => {
            const L = useList.getState();
            L.clearFilters();
            L.setQ('');
            L.setFilters({ my: [t.id] });
            navigate(dbHref(dbId, 'list'));
          }}
        >
          <span className="dot" style={{ background: dotColor(t.color) }} />
          <span>{t.name}</span>
          <span className="side-count">{tagUsage(c, t.id)}</span>
        </button>
      ))}
      {tags.length > FIRST && (
        <button type="button" className="side-item" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${tags.length}`}
        </button>
      )}
    </>
  );
}
