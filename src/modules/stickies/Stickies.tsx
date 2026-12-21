// Sticky notes, per database (collection `stickies`, synced, undoable): free-floating windows over the
// list page. Drag the top bar to move, the corner to resize, – to minimise to a tab, ✕ to delete.
// Markdown + LaTeX like other notes. Position, size and minimised state are synced; "show notes" is per device.
import { GripVertical, Ico, Pin, X } from '../../ui/icons';
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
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

export type Card = { id: string; text: string; color: number; order: number; x: number; y: number; w: number; h: number; min: boolean };
const W = 260;
const H = 200;

/** Keep a note reachable inside the window (at least its top bar). */
export function clampBox(b: { x: number; y: number; w: number; h: number }, vw: number, vh: number) {
  const w = Math.min(Math.max(160, b.w), Math.max(160, vw - 16));
  const h = Math.min(Math.max(100, b.h), Math.max(100, vh - 16));
  return { w, h, x: Math.min(Math.max(0, b.x), Math.max(0, vw - 80)), y: Math.min(Math.max(0, b.y), Math.max(0, vh - 36)) };
}

function cardsOf(s: DbSession): Card[] {
  return Object.entries(s.engine.collections.stickies ?? {})
    .map(([id, d], i) => ({
      id,
      text: String(d.text ?? ''),
      color: Number(d.color ?? 0),
      order: Number(d.order ?? 0),
      x: typeof d.x === 'number' ? d.x : 320 + 24 * i,
      y: typeof d.y === 'number' ? d.y : 140 + 24 * i,
      w: typeof d.w === 'number' ? d.w : W,
      h: typeof d.h === 'number' ? d.h : H,
      min: d.min === true,
    }))
    .sort((a, b) => a.order - b.order);
}

export function Stickies({ session }: { session: DbSession }) {
  const ro = session.engine.readOnly;
  const [open, setOpen] = useState(readOpen);
  const [edit, setEdit] = useState<string | null>(null);
  const [top, setTop] = useState<string[]>([]); // click order → stacking
  const cards = cardsOf(session);
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(KEY, open ? '0' : '1');
    } catch {
      /* private mode */
    }
  };
  const set = (id: string, patch: Partial<Card>, label: string) => {
    const cur = session.engine.collections.stickies?.[id] ?? {};
    session.engine.apply([{ op: 'set', col: 'stickies', id, doc: { ...cur, ...patch, updated: new Date().toISOString() } }], { label });
  };
  const raise = (id: string) => setTop(t => [...t.filter(x => x !== id), id]);
  const add = () => {
    const id = shortId('s');
    const n = cards.length;
    const box = clampBox({ x: Math.round(window.innerWidth / 2 - W / 2) + 24 * (n % 6), y: 140 + 24 * (n % 6), w: W, h: H }, window.innerWidth, window.innerHeight);
    session.engine.apply([{ op: 'set', col: 'stickies', id, doc: { text: '', color: n % 8, order: (cards.at(-1)?.order ?? 0) + 1, ...box, min: false, updated: new Date().toISOString() } }], { label: 'New sticky note' });
    if (!open) toggle();
    raise(id);
    setEdit(id);
  };

  if (!cards.length && ro) return null;
  const shown = open ? cards : [];
  return (
    <section className="stickies" aria-label="Sticky notes" data-testid="stickies">
      <div className="stk-head">
        <button type="button" className="linkbtn stk-toggle" aria-expanded={open} onClick={toggle}>
          <Ico icon={Pin} /> Notes ({cards.length}) {open ? '▴' : '▾'}
        </button>
        {!ro && (
          <Button size="sm" variant="ghost" onClick={add}>
            + Sticky note
          </Button>
        )}
      </div>
      {createPortal(
        <div className="stk-layer">
          {shown
            .filter(k => !k.min)
            .map(k => (
              <Note key={k.id} k={k} ro={ro} z={top.indexOf(k.id) + 1} editing={edit === k.id} setEditing={on => setEdit(on ? k.id : null)} raise={() => raise(k.id)} set={set} onDelete={() => session.engine.apply([{ op: 'del', col: 'stickies', id: k.id }], { label: 'Delete sticky note' })} />
            ))}
          <div className="stk-dock">
            {shown
              .filter(k => k.min)
              .map(k => (
                <button key={k.id} type="button" className="stk-tab" style={{ background: `var(--tag-${k.color}-bg)` }} title="Open this note" onClick={() => (set(k.id, { min: false }, 'Open sticky note'), raise(k.id))}>
                  <Ico icon={Pin} size={12} /> {k.text.trim().split('\n')[0]?.slice(0, 24) || 'Note'}
                </button>
              ))}
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}

function Note(props: { k: Card; ro: boolean; z: number; editing: boolean; setEditing: (on: boolean) => void; raise: () => void; set: (id: string, p: Partial<Card>, label: string) => void; onDelete: () => void }) {
  const { k, ro } = props;
  // live box while dragging / resizing; saved (synced) when you let go
  const [box, setBox] = useState(() => clampBox(k, window.innerWidth, window.innerHeight));
  const [draft, setDraft] = useState(k.text);
  const el = useRef<HTMLElement>(null);
  useEffect(() => setBox(clampBox(k, window.innerWidth, window.innerHeight)), [k.x, k.y, k.w, k.h]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onResize = () => setBox(b => clampBox(b, window.innerWidth, window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const startMove = (e: RPointerEvent) => {
    if (ro || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    props.raise();
    const x0 = e.clientX - box.x;
    const y0 = e.clientY - box.y;
    let cur = box;
    const move = (ev: PointerEvent) => setBox((cur = clampBox({ ...cur, x: ev.clientX - x0, y: ev.clientY - y0 }, window.innerWidth, window.innerHeight)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (cur.x !== k.x || cur.y !== k.y) props.set(k.id, { x: cur.x, y: cur.y }, 'Move sticky note');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const startResize = (e: RPointerEvent) => {
    if (ro) return;
    e.preventDefault();
    e.stopPropagation();
    props.raise();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const b0 = box;
    let cur = box;
    const move = (ev: PointerEvent) => setBox((cur = clampBox({ ...b0, w: b0.w + ev.clientX - x0, h: b0.h + ev.clientY - y0 }, window.innerWidth, window.innerHeight)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (cur.w !== k.w || cur.h !== k.h) props.set(k.id, { w: cur.w, h: cur.h }, 'Resize sticky note');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const save = () => {
    if (draft !== k.text) props.set(k.id, { text: draft }, 'Edit sticky note');
    props.setEditing(false);
  };
  const startEdit = () => {
    if (ro) return;
    setDraft(k.text);
    props.setEditing(true);
  };

  return (
    <article
      ref={el}
      className="stk"
      data-testid="sticky"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: 1 + props.z, background: `var(--tag-${k.color}-bg)` }}
      onPointerDown={props.raise}
      aria-label="Sticky note"
    >
      <header className="stk-bar-top" onPointerDown={startMove} title={ro ? undefined : 'Drag to move'}>
        <span className="stk-grip" aria-hidden="true">
          <Ico icon={GripVertical} size={14} />
        </span>
        {!ro && (
          <span className="stk-sws" role="radiogroup" aria-label="Colour">
            {Array.from({ length: 8 }, (_, i) => (
              <button key={i} type="button" role="radio" aria-checked={k.color === i} aria-label={`Colour ${i + 1}`} className="stk-sw" style={{ background: `var(--tag-${i}-fg)` }} onClick={() => props.set(k.id, { color: i }, 'Sticky colour')} />
            ))}
          </span>
        )}
        {!ro && (
          <>
            <button type="button" className="stk-btn" aria-label="Minimise sticky note" title="Minimise" onClick={() => props.set(k.id, { min: true }, 'Minimise sticky note')}>
              –
            </button>
            <button type="button" className="stk-btn stk-x" aria-label="Delete sticky note" title="Delete (Undo brings it back)" onClick={props.onDelete}>
              <Ico icon={X} size={14} />
            </button>
          </>
        )}
      </header>
      {props.editing ? (
        <div className="stk-edit">
          <textarea
            className="input stk-ed"
            aria-label="Sticky note text"
            autoFocus
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') props.setEditing(false);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
            }}
          />
          <Button size="sm" variant="primary" onClick={save}>
            Done
          </Button>
        </div>
      ) : (
        <div
          className="stk-text"
          role={ro ? undefined : 'button'}
          tabIndex={ro ? -1 : 0}
          title={ro ? undefined : 'Click to edit'}
          onClick={e => !(e.target as HTMLElement).closest('a') && startEdit()}
          onKeyDown={e => e.key === 'Enter' && startEdit()}
        >
          {k.text.trim() ? <RichText text={k.text} cacheKey={'stk::' + k.id} /> : <span className="muted">Empty note: click to write</span>}
        </div>
      )}
      {!ro && <span className="stk-resize" aria-hidden="true" onPointerDown={startResize} title="Drag to resize" />}
    </article>
  );
}
