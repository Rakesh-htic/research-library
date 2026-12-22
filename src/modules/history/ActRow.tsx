import type { ReactNode } from 'react';
import type { Collections } from '../../core/schemas';
import { actSummary, evText, whoLabel, type Act } from './history';
import { useApp } from '../../state/app';
import { when } from './useHistory';

export function ActRow({ a, c, action }: { a: Act; c: Collections; action?: ReactNode }) {
  const extra = a.events.length - 1;
  const me = useApp(s => s.profile?.email);
  const other = !!a.who && !!me && a.who.toLowerCase() !== me.toLowerCase();
  return (
    <li className="hi">
      <span className="hi-when">{when(a.t)}</span>
      <span className={`hi-who who-${a.by}${other ? ' who-other' : ''}`} title={other ? a.who : undefined}>
        {whoLabel(a, me)}
      </span>
      <details className="hi-what">
        <summary>
          {actSummary(a, c)}
          {extra > 0 && <span className="muted small"> +{extra} more</span>}
        </summary>
        <ul>
          {a.events.slice(0, 40).map(e => (
            <li key={e.id}>{evText(e, c)}</li>
          ))}
          {a.events.length > 40 && <li>…</li>}
        </ul>
      </details>
      <span className="hi-act">{action}</span>
    </li>
  );
}
