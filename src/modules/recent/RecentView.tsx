import { Ico, FileText } from '../../ui/icons';
import { useState } from 'react';
import { toPaper } from '../../core/model';
import { ago, Button } from '../../ui/ui';
import { useEditor } from '../editor/store';
import { paperHref, plainClick } from '../../router';
import { usePdfViewer } from '../pdf/viewerStore';
import type { ViewProps } from '../types';
import { useRecent, type RecentItem } from './recent';
import './recent.css';

const WHAT: Record<string, string> = { opened: 'Opened', read: 'Read PDF', edited: 'Edited' };
type Kind = 'all' | 'read' | 'edited' | 'opened';

function group(t: string, now = new Date()): string {
  const d = new Date(t);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (day(now) - day(d)) / 86_400_000;
  return diff < 1 ? 'Today' : diff < 2 ? 'Yesterday' : diff < 7 ? 'This week' : diff < 31 ? 'This month' : 'Older';
}

/** Recently opened, read (PDF) or edited papers, newest first, grouped by day. */
export function RecentView({ session }: ViewProps) {
  const c = session.engine.collections;
  const items = useRecent(s => s.items);
  const [kind, setKind] = useState<Kind>('all');
  const rows = Object.entries(items)
    .filter(([pid]) => c.papers?.[pid])
    .map(([pid, it]) => ({ pid, it, t: (kind === 'all' ? it.t : it[kind]) ?? '' }))
    .filter(r => r.t)
    .sort((a, b) => (a.t < b.t ? 1 : -1));
  let last = '';
  return (
    <div className="recent">
      <div className="fgroup" role="group" aria-label="Show">
        {(['all', 'read', 'edited', 'opened'] as const).map(k => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {k === 'all' ? 'All' : WHAT[k]}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p className="muted">Nothing yet. Papers you open, read or edit show up here, on every device.</p>
      ) : (
        <ul className="recent-list" data-testid="recent">
          {rows.map(({ pid, it, t }) => {
            const g = group(t);
            const head = g !== last ? ((last = g), <li key={'g' + g} className="recent-g">{g}</li>) : null;
            const p = toPaper(pid, c.papers![pid]!);
            return [
              head,
              <li key={pid} className="recent-row">
                <a
                  className="recent-t"
                  href={paperHref(session.info.dbId, pid)}
                  onClick={e => {
                    if (!plainClick(e)) return;
                    e.preventDefault();
                    useEditor.getState().open(pid, 'n');
                  }}
                >
                  {p.title}
                </a>
                <span className="recent-meta">
                  {kinds(it)} · {ago(t)}
                </span>
                {c.files?.[pid] && (
                  <Button size="sm" variant="ghost" onClick={() => usePdfViewer.getState().open(pid)}>
                    <Ico icon={FileText} size={14} /> PDF
                  </Button>
                )}
              </li>,
            ];
          })}
        </ul>
      )}
    </div>
  );
}

const kinds = (it: RecentItem) =>
  (['read', 'edited', 'opened'] as const)
    .filter(k => it[k])
    .map(k => WHAT[k])
    .join(', ');
