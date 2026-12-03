// Sticky note cards on the list page, per database (collection `stickies`, synced, undoable).
// Markdown + LaTeX like other notes. The strip folds away (remembered on this device).
import { useState } from 'react';
import type { DbSession } from '../../core/sync';
import { shortId } from '../../core/ids';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import './stickies.css';

const KEY = 'rl-stickies-open';
const readOpen = () => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
};

type Card = { id: string; text: string; color: number; order: number };

export function Stickies({ session }: { session: DbSession }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const [open, setOpen] = useState(readOpen);
  const [edit, setEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const cards: Card[] = Object.entries(c.stickies ?? {})
    .map(([id, d]) => ({ id, text: String(d.text ?? ''), color: Number(d.color ?? 0), order: Number(d.order ?? 0) }))
    .sort((a, b) => a.order - b.order);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(KEY, open ? '0' : '1');
    } catch {
      /* private mode */
    }
  };
  const set = (id: string, patch: Partial<Card>, label: string) => {
    const cur = c.stickies?.[id] ?? {};
    session.engine.apply([{ op: 'set', col: 'stickies', id, doc: { ...cur, ...patch, updated: new Date().toISOString() } }], { label });
  };
  const add = () => {
    const id = shortId('s');
    session.engine.apply([{ op: 'set', col: 'stickies', id, doc: { text: '', color: cards.length % 8, order: (cards.at(-1)?.order ?? 0) + 1, updated: new Date().toISOString() } }], { label: 'New sticky note' });
    if (!open) toggle();
    setEdit(id);
    setDraft('');
  };
  const save = (id: string) => {
    if (draft !== (c.stickies?.[id]?.text ?? '')) set(id, { text: draft }, 'Edit sticky note');
    setEdit(null);
  };

  if (!cards.length && ro) return null;
  return (
    <section className="stickies" aria-label="Sticky notes" data-testid="stickies">
      <div className="stk-head">
        <button type="button" className="linkbtn stk-toggle" aria-expanded={open} onClick={toggle}>
          📌 Notes ({cards.length}) {open ? '▴' : '▾'}
        </button>
        {!ro && (
          <Button size="sm" variant="ghost" onClick={add}>
            + Sticky note
          </Button>
        )}
      </div>
      {open && cards.length > 0 && (
        <div className="stk-cards">
          {cards.map(k => (
            <article key={k.id} className="stk" style={{ background: `var(--tag-${k.color}-bg)` }} data-testid="sticky">
              {edit === k.id ? (
                <>
                  <textarea
                    className="input stk-ed"
                    aria-label="Sticky note text"
                    autoFocus
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Escape') setEdit(null);
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(k.id);
                    }}
                  />
                  <div className="stk-bar">
                    <div className="swatches" role="radiogroup" aria-label="Colour">
                      {Array.from({ length: 8 }, (_, i) => (
                        <button key={i} type="button" role="radio" aria-checked={k.color === i} aria-label={`Colour ${i + 1}`} className="swatch stk-sw" style={{ background: `var(--tag-${i}-fg)` }} onClick={() => set(k.id, { color: i }, 'Sticky colour')} />
                      ))}
                    </div>
                    <Button size="sm" variant="primary" onClick={() => save(k.id)}>
                      Done
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div
                    className="stk-text"
                    role={ro ? undefined : 'button'}
                    tabIndex={ro ? -1 : 0}
                    title={ro ? undefined : 'Click to edit'}
                    onClick={e => !ro && !(e.target as HTMLElement).closest('a') && (setEdit(k.id), setDraft(k.text))}
                    onKeyDown={e => !ro && e.key === 'Enter' && (setEdit(k.id), setDraft(k.text))}
                  >
                    {k.text.trim() ? <RichText text={k.text} cacheKey={'stk::' + k.id} /> : <span className="muted">Empty note: click to write</span>}
                  </div>
                  {!ro && (
                    <button type="button" className="stk-del" aria-label="Delete sticky note" title="Delete (Undo brings it back)" onClick={() => session.engine.apply([{ op: 'del', col: 'stickies', id: k.id }], { label: 'Delete sticky note' })}>
                      ✕
                    </button>
                  )}
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
