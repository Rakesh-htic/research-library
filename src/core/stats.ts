// Header stats, same meaning as the desktop app's stats():
// in the list · not required · my tags · papers I tagged · papers with my notes · my columns
import type { Collections } from './schemas';

export type HeaderStats = { inList: number; notRequired: number; tags: number; tagged: number; withNotes: number; columns: number };

export function headerStats(c: Collections): HeaderStats {
  const papers = c.papers ?? {};
  const out = c.excluded ?? {};
  const isOut = (pid: string) => pid in out;
  const notRequired = Object.keys(papers).filter(isOut).length;
  let tagged = 0;
  for (const [pid, d] of Object.entries(c.papertags ?? {})) if (pid in papers && !isOut(pid) && Array.isArray(d.tags) && d.tags.length) tagged++;
  let withNotes = 0;
  for (const [pid, d] of Object.entries(c.notes ?? {})) if (pid in papers && !isOut(pid) && typeof d.text === 'string' && d.text.trim()) withNotes++;
  return {
    inList: Object.keys(papers).length - notRequired,
    notRequired,
    tags: Object.keys(c.tagdefs ?? {}).length,
    tagged,
    withNotes,
    columns: Object.keys(c.coldefs ?? {}).length,
  };
}
