// Marks on screen: status pill (menu), stars, flag chips, the Details section with keyboard shortcuts.
import { chipStyle } from '../../ui/colors';
import { useEffect } from 'react';
import type { DbSession } from '../../core/sync';
import { isTextBox } from '../../views/DatabaseShell';
import { markOf as markOfShared, marksConfig, nextStatus, othersMarks, setMarkOps, toggleFlag, type Mark, type MarksConfig } from './marks';
import type { Collections } from '../../core/schemas';
import { me } from './me';
import './marks.css';

const markOf = (c: Collections, pid: string) => markOfShared(c, pid, me());
const apply = (s: DbSession, pid: string, patch: Mark, label: string) => {
  const ops = setMarkOps(s.engine.collections, pid, patch, me());
  if (ops.length) s.engine.apply(ops, { label });
};

/** Status in the table: a native dropdown styled as a pill (cheap: 100s of rows). */
export function StatusPill({ session, pid, title }: { session: DbSession; pid: string; title: string }) {
  const c = session.engine.collections;
  const cfg = marksConfig(c);
  const m = markOf(c, pid);
  const st = cfg.statuses.find(s => s.id === m.status);
  return (
    <select
      className={`mk-status${st ? '' : ' mk-empty'}`}
      style={st ? chipStyle(st.color) : undefined}
      aria-label={`Status of ${title}`}
      value={st?.id ?? ''}
      disabled={session.engine.readOnly}
      onChange={e => {
        const v = e.target.value;
        apply(session, pid, { status: v }, v ? `Status: ${cfg.statuses.find(x => x.id === v)?.name ?? v}` : 'Clear status');
      }}
    >
      <option value="">{st ? 'No status' : 'Set status'}</option>
      {cfg.statuses.map(s => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

export function Stars({ session, pid, title, size = 'sm' }: { session: DbSession; pid: string; title: string; size?: 'sm' | 'lg' }) {
  const m = markOf(session.engine.collections, pid);
  const n = m.stars ?? 0;
  const ro = session.engine.readOnly;
  return (
    <span className={`mk-stars mk-stars-${size}${n ? '' : ' mk-empty'}`} role="radiogroup" aria-label={`Relevance of ${title}`}>
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={`${i} of 5`} className={i <= n ? 'on' : ''} disabled={ro} onClick={() => apply(session, pid, { stars: n === i ? 0 : i }, n === i ? 'Clear relevance' : `Relevance ${i}`)}>
          ★
        </button>
      ))}
    </span>
  );
}

/** Small chips of the flags a paper has (title cell). */
export function FlagChips({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const cfg = marksConfig(c);
  const flags = markOf(c, pid).flags ?? [];
  if (!flags.length) return null;
  return (
    <>
      {cfg.flags
        .filter(f => flags.includes(f.id))
        .map(f => (
          <span key={f.id} className="mk-flag" style={chipStyle(f.color)}>
            {f.name}
          </span>
        ))}
    </>
  );
}

/** Details panel section: status steps, stars, flags. Keys (outside text boxes): 1–5 stars · 0 clear · S next status · F first flag. */
export function DetailsMarks({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const cfg = marksConfig(c);
  const m = markOf(c, pid);
  const ro = session.engine.readOnly;
  const title = String(c.papers?.[pid]?.title ?? '');

  useEffect(() => {
    if (ro) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextBox(e.target as HTMLElement | null) || document.querySelector('[role="dialog"], [role="menu"]')) return;
      const cc = session.engine.collections;
      const cur = markOf(cc, pid);
      const k = e.key.toLowerCase();
      if (/^[0-5]$/.test(k)) apply(session, pid, { stars: Number(k) }, Number(k) ? `Relevance ${k}` : 'Clear relevance');
      else if (k === 's') apply(session, pid, { status: nextStatus(marksConfig(cc), cur.status) }, 'Status');
      else if (k === 'f' && marksConfig(cc).flags[0]) apply(session, pid, { flags: toggleFlag(cur, marksConfig(cc).flags[0]!.id) }, 'Flag');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session, pid, ro]);

  return (
    <section className="details-sec mk-details" aria-label="Marks">
      <div className="mk-grid">
        <span className="mk-lab">Status</span>
        <div className="mk-steps" role="radiogroup" aria-label="Status">
          {cfg.statuses.map(s => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={m.status === s.id}
              disabled={ro}
              style={m.status === s.id ? { ...chipStyle(s.color), borderColor: 'transparent' } : undefined}
              onClick={() => apply(session, pid, { status: m.status === s.id ? '' : s.id }, `Status: ${s.name}`)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <span className="mk-lab">Relevance</span>
        <Stars session={session} pid={pid} title={title} size="lg" />
        <span className="mk-lab">Flags</span>
        <div className="mk-flags">
          {cfg.flags.map(f => {
            const on = (m.flags ?? []).includes(f.id);
            return (
              <button key={f.id} type="button" aria-pressed={on} disabled={ro} style={on ? { ...chipStyle(f.color), borderColor: 'transparent' } : undefined} onClick={() => apply(session, pid, { flags: toggleFlag(m, f.id) }, `Flag: ${f.name}`)}>
                {f.name}
              </button>
            );
          })}
        </div>
      </div>
      {cfg.personal && <Others c={c} pid={pid} cfg={cfg} />}
      {!ro && <p className="mk-keys">Keys: 1–5 stars · 0 clear · S next status · F {cfg.flags[0]?.name ?? 'flag'}</p>}
    </section>
  );
}

/** Personal mode: what the others marked (read-only). */
function Others({ c, pid, cfg }: { c: Collections; pid: string; cfg: MarksConfig }) {
  const list = othersMarks(c, pid, me());
  if (!list.length) return null;
  return (
    <div className="mk-others" role="group" aria-label="Others' marks">
      <span className="mk-lab">Others</span>
      <ul>
        {list.map(({ who, mark }) => {
          const st = cfg.statuses.find(s => s.id === mark.status);
          return (
            <li key={who}>
              <span className="mk-who">{who.split('@')[0]}</span>
              {st && (
                <span className="mk-flag" style={chipStyle(st.color)}>
                  {st.name}
                </span>
              )}
              {!!mark.stars && <span className="mk-ostars" aria-label={`${mark.stars} of 5`}>{'★'.repeat(mark.stars)}</span>}
              {cfg.flags
                .filter(f => mark.flags?.includes(f.id))
                .map(f => (
                  <span key={f.id} className="mk-flag" style={chipStyle(f.color)}>
                    {f.name}
                  </span>
                ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
