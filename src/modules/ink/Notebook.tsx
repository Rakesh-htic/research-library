// Pen notes, full window (2.12): #/db/<id>/notebook/<paperId>. Big A4 pages you scroll, paper per page,
// floating pen bar, zoom (pinch, Ctrl+wheel, buttons), page list; two-finger tap = undo, three = redo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { ArrowLeft, Ellipsis, Ico, LayoutList, Redo2, Undo2, ZoomIn, ZoomOut } from '../../ui/icons';
import { Button, Menu } from '../../ui/ui';
import { useStoredState } from '../../ui/stored';
import { isTextBox } from '../../views/DatabaseShell';
import { InkPage } from './InkPage';
import { InkToolbar, inkSettings, useInk } from './InkToolbar';
import { clampZoom, useTouchGestures } from './gestures';
import { closeNotebook } from './link';
import { pasteFromClip, useInkClip } from './lasso';
import { addPageImage, pickImage } from './image';
import { PAPERS, changeOps, itemsOf, insertPageOps, movePageOps, pagePaper, pageRatio, removeSketchPageOps, setPaperOps, setSketchPagesOps, sketchPages, strokesOf, type InkItem, type Stroke } from './ink';
import './notebook.css';

const MAX_W = 900;

export function Notebook({ session, arg: pid }: { session: DbSession; dbId: string; arg: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const doc = c.papers?.[pid];
  const pages = sketchPages(c, pid);
  const ratio = pageRatio(c, pid);
  const all = strokesOf(c, pid, 'sketch');
  const byPage = useMemo(() => {
    const m = new Map<number, Stroke[]>();
    for (const s of all) m.set(s.page, [...(m.get(s.page) ?? []), s]);
    return m;
  }, [all]);
  const allItems = itemsOf(c, pid, 'sketch');
  const itemsByPage = useMemo(() => {
    const m = new Map<number, InkItem[]>();
    for (const b of allItems) m.set(b.page, [...(m.get(b.page) ?? []), b]);
    return m;
  }, [allItems]);
  const clipFull = useInkClip(s => s.strokes.length + s.items.length > 0);
  const [msg, setMsg] = useState('');
  const inkUi = useInk();
  const cfg = ro ? { ...inkSettings(inkUi), tool: null } : inkSettings(inkUi);
  const view = { ...cfg, tool: null };

  const scroll = useRef<HTMLDivElement>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [base, setBase] = useState(700);
  const [zoom, setZoom] = useStoredState('rl-nb-zoom', 1);
  const [side, setSide] = useStoredState('rl-nb-pages', typeof window !== 'undefined' && window.innerWidth > 900);
  const [current, setCurrent] = useState(1);
  const [pinch, setPinch] = useState<{ s: number; ox: number; oy: number } | null>(null);
  const w = Math.round(base * zoom);

  // the pen is ready when the notebook opens
  useEffect(() => {
    if (!ro && !useInk.getState().tool) useInk.getState().set({ tool: 'pen' });
  }, [ro]);
  // page width follows the window
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    setScrollEl(el);
    const obs = new ResizeObserver(() => setBase(Math.max(260, Math.min(MAX_W, el.clientWidth - 48))));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  // Esc (outside text boxes and dialogs) goes back
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || isTextBox(e.target as HTMLElement | null) || document.querySelector('[role="dialog"], [role="menu"]')) return;
      closeNotebook();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** zoom by `k`, keeping the point under (cx, cy) in place */
  const zoomBy = useCallback(
    (next: number, cx?: number, cy?: number) => {
      const el = scroll.current;
      const z = clampZoom(next);
      if (!el || z === zoom) return setZoom(z);
      const r = el.getBoundingClientRect();
      const ax = (cx ?? r.left + r.width / 2) - r.left;
      const ay = (cy ?? r.top + r.height / 2) - r.top;
      const k = z / zoom;
      const px = el.scrollLeft + ax;
      const py = el.scrollTop + ay;
      setZoom(z);
      requestAnimationFrame(() => {
        el.scrollLeft = px * k - ax;
        el.scrollTop = py * k - ay;
      });
    },
    [zoom, setZoom],
  );
  // Ctrl + wheel (and trackpad pinch) zooms
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomBy(zoom * Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, zoomBy]);

  // images: the Image button, or paste a picture (Ctrl+V) onto the page in view
  const curRef = useRef(1);
  curRef.current = current;
  const putImage = (f: File) =>
    void addPageImage(session, pid, Math.min(curRef.current, sketchPages(session.engine.collections, pid)) || 1, ratio, f, setMsg).then(err => setMsg(err));
  useEffect(() => {
    if (ro) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
      const f = Array.from(e.clipboardData?.files ?? []).find(x => x.type.startsWith('image/'));
      if (f && sketchPages(session.engine.collections, pid) > 0) {
        e.preventDefault();
        putImage(f);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  useTouchGestures(scroll, {
    onUndo: () => session.engine.undo(),
    onRedo: () => session.engine.redo(),
    onPinch: (s, cx, cy) => {
      const el = scroll.current!;
      const r = el.getBoundingClientRect();
      setPinch(p => p ? { ...p, s } : { s, ox: el.scrollLeft + cx - r.left, oy: el.scrollTop + cy - r.top });
    },
    onPinchEnd: (s, cx, cy) => {
      setPinch(null);
      zoomBy(zoom * s, cx, cy);
    },
    twoFingerPan: !cfg.pencilOnly,
  });

  // which page is in view
  const onScroll = () => {
    const el = scroll.current;
    if (!el) return;
    const mark = el.scrollTop + el.clientHeight / 3;
    let cur = 1;
    for (const f of el.querySelectorAll<HTMLElement>('[data-nb-page]')) if (f.offsetTop <= mark) cur = Number(f.dataset.nbPage);
    setCurrent(cur);
  };
  const goTo = (n: number) => {
    const el = scroll.current?.querySelector<HTMLElement>(`[data-nb-page="${n}"]`);
    if (el && scroll.current) scroll.current.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' });
  };
  const apply = (ops: Parameters<typeof session.engine.apply>[0], label: string) => ops.length && session.engine.apply(ops, { label });
  const addPage = () => {
    apply(setSketchPagesOps(session.engine.collections, pid, pages + 1), 'New page');
    window.setTimeout(() => goTo(pages + 1), 50);
  };

  if (!doc) return <p className="muted fullpage-msg">This paper is not in the database (deleted?).</p>;
  return (
    <div className="nb" data-testid="notebook">
      <header className="nb-head">
        <button type="button" className="reader-back" onClick={closeNotebook} aria-label="Back (Esc)">
          <Ico icon={ArrowLeft} /> Back
        </button>
        <span className="nb-title" title={String(doc.title ?? '')}>
          {String(doc.title ?? '')}
        </span>
        <span className="nb-pos muted small" aria-live="polite">
          {pages ? `Page ${current} / ${pages}` : ''}
        </span>
        <span className="nb-tools">
          <Button variant="ghost" size="sm" aria-label="Page list" aria-pressed={side} title="Show or hide the page list" onClick={() => setSide(!side)}>
            <Ico icon={LayoutList} />
          </Button>
          <span className="nb-zoom" role="group" aria-label="Zoom">
            <button type="button" className="tool" aria-label="Zoom out" onClick={() => zoomBy(zoom / 1.25)}>
              <Ico icon={ZoomOut} />
            </button>
            <button type="button" className="tool nb-zoom-v" aria-label="Fit width" title="Fit the width" onClick={() => zoomBy(1)}>
              {Math.round(zoom * 100)} %
            </button>
            <button type="button" className="tool" aria-label="Zoom in" onClick={() => zoomBy(zoom * 1.25)}>
              <Ico icon={ZoomIn} />
            </button>
          </span>
          {!ro && (
            <>
              <button type="button" className="tool" aria-label="Undo" title="Undo (Ctrl+Z · two-finger tap)" onClick={() => session.engine.undo()}>
                <Ico icon={Undo2} />
              </button>
              <button type="button" className="tool" aria-label="Redo" title="Redo (Ctrl+Shift+Z · three-finger tap)" onClick={() => session.engine.redo()}>
                <Ico icon={Redo2} />
              </button>
            </>
          )}
        </span>
      </header>
      <div className="nb-body">
        {side && pages > 0 && (
          <nav className="nb-side" aria-label="Pages">
            {Array.from({ length: pages }, (_, i) => i + 1).map(n => (
              <button key={n} type="button" className="nb-thumb" aria-label={`Go to page ${n}`} aria-current={n === current ? 'page' : undefined} onClick={() => goTo(n)}>
                <InkPage session={session} pid={pid} n={n} w={96} ratio={ratio} paper={pagePaper(c, pid, n)} strokes={byPage.get(n) ?? []} items={itemsByPage.get(n)} ink={view} />
                <span>{n}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="nb-main">
          {!ro && (
            <div className="nb-bar">
              <InkToolbar pencilSwitch pages onImage={pages > 0 ? () => pickImage(putImage) : undefined} />
            </div>
          )}
          {msg && (
            <p className="nb-msg" role="status">
              {msg}
              <button type="button" className="linkbtn" onClick={() => setMsg('')}>
                OK
              </button>
            </p>
          )}
          <div className="nb-scroll" ref={scroll} onScroll={onScroll}>
            <div className="nb-pages" style={pinch ? { transform: `scale(${pinch.s})`, transformOrigin: `${pinch.ox}px ${pinch.oy}px` } : undefined}>
              {pages === 0 ? (
                <div className="nb-empty">
                  <p className="muted">No pen notes for this paper yet.</p>
                  {!ro && (
                    <Button variant="primary" onClick={addPage}>
                      + First page
                    </Button>
                  )}
                </div>
              ) : (
                Array.from({ length: pages }, (_, i) => i + 1).map(n => {
                  const paper = pagePaper(c, pid, n);
                  return (
                    <figure key={n} className="nb-fig" data-nb-page={n} aria-label={`Page ${n}`}>
                      <InkPage session={session} pid={pid} n={n} w={w} ratio={ratio} paper={paper} strokes={byPage.get(n) ?? []} items={itemsByPage.get(n)} ink={cfg} root={scrollEl} />
                      <figcaption className="nb-cap">
                        <span>Page {n}</span>
                        {!ro && (
                          <Menu
                            label={`Page ${n} options`}
                            trigger={
                              <button type="button" className="tool" aria-label={`Page ${n} options`}>
                                <Ico icon={Ellipsis} />
                              </button>
                            }
                            items={[
                              ...PAPERS.map(p => ({ label: `${p.id === paper ? '✓ ' : ' '}${p.label} paper`, onSelect: () => apply(setPaperOps(session.engine.collections, pid, n, p.id), 'Page paper') })),
                              'sep' as const,
                              {
                                label: 'Paste here',
                                disabled: !clipFull,
                                onSelect: () => {
                                  const p = pasteFromClip(pid, 'sketch', n, `${pid}|sketch|${n}`);
                                  if (p) apply(changeOps(session.engine.collections, p), 'Paste');
                                },
                              },
                              { label: 'Insert a page after', onSelect: () => apply(insertPageOps(session.engine.collections, pid, n), 'Insert page') },
                              { label: 'Move page up', disabled: n === 1, onSelect: () => (apply(movePageOps(session.engine.collections, pid, n, -1), 'Move page'), window.setTimeout(() => goTo(n - 1), 50)) },
                              { label: 'Move page down', disabled: n === pages, onSelect: () => (apply(movePageOps(session.engine.collections, pid, n, 1), 'Move page'), window.setTimeout(() => goTo(n + 1), 50)) },
                              'sep' as const,
                              { label: 'Delete page', danger: true, onSelect: () => apply(removeSketchPageOps(session.engine.collections, pid, n), 'Delete page') },
                            ]}
                          />
                        )}
                      </figcaption>
                    </figure>
                  );
                })
              )}
              {!ro && pages > 0 && (
                <Button className="nb-add" onClick={addPage}>
                  + Page
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
