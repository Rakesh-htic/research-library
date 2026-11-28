import type { ReactNode } from 'react';
import type { Collections } from '../../core/schemas';
import { actSummary, evText, who, type Act } from './history';
import { when } from './useHistory';

export function ActRow({ a, c, action }: { a: Act; c: Collections; action?: ReactNode }) {
  const extra = a.events.length - 1;
  return (
    <li className="hi">
      <span className="hi-when">{when(a.t)}</span>
      <span className={`hi-who who-${a.by}`}>{who(a.by)}</span>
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
