// Fetch missing abstracts: one request at a time (polite to the APIs), saved in small batches.
import type { DbSession } from '../../core/sync';
import { toPaper } from '../../core/model';
import type { Op } from '../../core/engine';

export type AbstractFor = (p: { id: string; doi: string; openalexId: string }) => Promise<string>;

/** Papers without an abstract that we can look up (DOI or OpenAlex id). */
export function missingAbstracts(session: DbSession): string[] {
  return Object.entries(session.engine.collections.papers ?? {})
    .filter(([pid, d]) => !String(d.abstract ?? '').trim() && (d.doi || d.openalexId || /^W\d+$/.test(pid)))
    .map(([pid]) => pid);
}

export async function fetchAbstracts(
  session: DbSession,
  pids: string[],
  abstractFor: AbstractFor,
  progress: (done: number, found: number) => void,
  opts: { delayMs?: number; batch?: number; stop?: () => boolean } = {},
): Promise<{ done: number; found: number }> {
  const delay = opts.delayMs ?? 250;
  const batch = opts.batch ?? 10;
  let pending: Op[] = [];
  let found = 0;
  let done = 0;
  const flush = () => {
    if (pending.length) session.engine.apply(pending, { label: 'Fetch abstracts' });
    pending = [];
  };
  for (const pid of pids) {
    if (opts.stop?.()) break;
    const d = session.engine.collections.papers?.[pid];
    if (d && !String(d.abstract ?? '').trim()) {
      const p = toPaper(pid, d);
      try {
        const t = await abstractFor({ id: pid, doi: p.doi, openalexId: p.openalexId });
        const cur = session.engine.collections.papers?.[pid];
        if (t && cur && !String(cur.abstract ?? '').trim()) {
          pending.push({ op: 'set', col: 'papers', id: pid, doc: { ...cur, abstract: t } });
          found++;
        }
      } catch {
        /* offline or not found: skip */
      }
      if (delay) await new Promise(r => setTimeout(r, delay));
    }
    done++;
    if (pending.length >= batch) flush();
    progress(done, found);
  }
  flush();
  return { done, found };
}
