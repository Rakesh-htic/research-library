import { useCallback, useEffect, useState } from 'react';
import type { RLEvent } from '../../core/schemas';
import type { DbSession } from '../../core/sync';

/** The full event log of a database (Drive + unsent), kept live as new changes happen. */
export function useHistory(session: DbSession) {
  const [events, setEvents] = useState<RLEvent[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    session
      .loadHistory()
      .then(setEvents)
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, [session]);
  useEffect(() => {
    load();
    return session.engine.subscribe(evs =>
      setEvents(cur => {
        if (!cur) return cur;
        const have = new Set(cur.map(e => e.id));
        return [...cur, ...evs.filter(e => !have.has(e.id))];
      }),
    );
  }, [session, load]);
  return { events, error, reload: load };
}

export const when = (t: string) => {
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};
