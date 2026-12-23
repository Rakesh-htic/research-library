// In-app PDF viewer (pdf.js): lazy pages with a text layer (select text), thumbnails, zoom / fit width,
// search (every occurrence marked, prev / next, Ctrl+F), highlights in 5 colours with comments, a highlights panel (click to jump), Markdown export, download.
import { pdfHighlight } from '../../../ui/colors';
import { ColorInput, ColorPicker } from '../../../ui/ColorPicker';
import { Crop, Download, Highlighter, Ico, MessageSquare, MessageSquarePlus, Moon, PanelsTopLeft, Strikethrough, TextQuote, Underline, X } from '../../../ui/icons';
import { usePdfTools, type PdfTool } from './tools';
import { ToolLayer, type Box } from './ToolLayer';
import { LinkLayer, destPage } from './LinkLayer';
import { Outline } from './Outline';
import { addMediaFiles } from '../../media/MediaSection';
import { fieldText, setFieldOps } from '../../editor/fields';
import { noteTemplate, quoteIntoNote } from '../../notes/sections';
import 'pdfjs-dist/web/pdf_viewer.css';
import { activity } from '../../../core/activity';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DbSession } from '../../../core/sync';
import { useApp } from '../../../state/app';
import { RichText } from '../../../rich/RichText';
import { Button } from '../../../ui/ui';
import { ANN_COLORS, addAnnOps, addNoteOps, annotationsMarkdown, annotationsOf, deleteAnnOps, normaliseRects, updateAnnOps, type Ann, type Rect } from '../annotations';
import { pdfCache } from '../cache';
import { getPdfjs, openPdf, type PdfjsLib } from '../pdfjs';
import { usePdfViewer } from '../viewerStore';
import { InkLayer } from '../../ink/InkLayer';
import { InkToolbar, inkSettings, useInk } from '../../ink/InkToolbar';
import { addStrokeOps, changeOps, eraseOps, strokesOf } from '../../ink/ink';
import './viewer.css';

type Size = { w: number; h: number };
type Pending = { page: number; rects: Rect[]; quote: string; x: number; y: number } | null;

export function PdfViewer({ session, pid, embedded = false, onClose, showTitle = !embedded, panel = true }: { session: DbSession; pid: string; embedded?: boolean; onClose?: () => void; showTitle?: boolean; panel?: boolean }) {
  const c = session.engine.collections;
  const file = c.files?.[pid];
  const driveId = String(file?.driveId ?? '');
  const ro = session.engine.readOnly;
  const cacheMB = useApp(s => Number(s.registry?.settings?.pdfCacheMB ?? 500));
  useEffect(() => activity.emit(pid, 'read'), [pid]);
  const [lib, setLib] = useState<PdfjsLib | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [err, setErr] = useState('');
  const [scale, setScale] = useState(0); // 0 = fit width
  const [fit, setFit] = useState(1);
  const [thumbs, setThumbs] = useState(!embedded);
  const [side, setSide] = useState(panel);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; hits: Hit[] } | null>(null);
  const [hit, setHit] = useState(0);
  const searchBox = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pageEls = useRef<(HTMLDivElement | null)[]>([]);
  const texts = useRef<string[][]>([]);
  const jump = usePdfViewer(s => s.jump);
  const anns = annotationsOf(c, pid);
  const strokes = strokesOf(c, pid, 'pdf');
  const inkUi = useInk();
  const inkCfg = inkSettings(inkUi);

  // load: offline cache → Drive
  useEffect(() => {
    let alive = true;
    let d: PDFDocumentProxy | null = null;
    setErr('');
    setDoc(null);
    (async () => {
      if (!driveId) throw new Error('This paper has no PDF yet.');
      const L = await getPdfjs();
      const b = await pdfCache(cacheMB).get(driveId, () => session.downloadFile(driveId));
      d = await openPdf(await b.arrayBuffer(), L);
      const ss: Size[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const vp = (await d.getPage(i)).getViewport({ scale: 1 });
        ss.push({ w: vp.width, h: vp.height });
      }
      if (!alive) return;
      setLib(L);
      setBlob(b);
      setSizes(ss);
      setDoc(d);
    })().catch(e => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      void d?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveId, session]);

  // fit width follows the pane size
  useEffect(() => {
    const el = scroller.current;
    if (!el || !sizes.length) return;
    const ro = new ResizeObserver(() => setFit(Math.max(0.3, (el.clientWidth - 32) / Math.max(...sizes.map(s => s.w)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sizes]);
  const s = scale || fit;

  const goto = useCallback((p: number, smooth = true) => {
    pageEls.current[p - 1]?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  useEffect(() => {
    if (jump && doc) {
      goto(jump.page, false);
      if (jump.ann) setFlash(jump.ann);
    }
  }, [jump, doc, goto]);

  // current page from scroll position
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    // the page under the upper third of the view; at the very bottom: the last page (it can't reach the top)
    const probe = el.scrollTop + el.clientHeight * 0.35;
    let p = 1;
    pageEls.current.forEach((pe, i) => pe && pe.offsetTop <= probe && (p = i + 1));
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) p = pageEls.current.filter(Boolean).length || p;
    setPage(p);
  };

  // search: every occurrence in the PDF's own text (per text piece, in reading order), never the page around it
  const runSearch = useCallback(
    async (query: string) => {
      const needle = query.trim().toLowerCase();
      if (!doc || !needle) return setFound(null);
      const hits: Hit[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        if (texts.current[i - 1] === undefined) {
          const tc = await (await doc.getPage(i)).getTextContent();
          texts.current[i - 1] = (tc.items as { str?: string }[]).map(x => (x.str ?? '').toLowerCase());
        }
        let n = 0;
        for (const str of texts.current[i - 1]!) for (let k = str.indexOf(needle); k >= 0; k = str.indexOf(needle, k + needle.length)) hits.push({ page: i, n: n++ });
      }
      setFound({ q: needle, hits });
      setHit(0);
      if (hits[0]) goto(hits[0].page, false);
    },
    [doc, goto],
  );
  // search as you type (short pause)
  useEffect(() => {
    const t = window.setTimeout(() => void runSearch(q), 250);
    return () => window.clearTimeout(t);
  }, [q, runSearch]);
  const step = (d: number) => {
    if (!found?.hits.length) return;
    const n = (hit + d + found.hits.length) % found.hits.length;
    setHit(n);
    goto(found.hits[n]!.page, false);
  };
  const cur = found?.hits[hit];
  // Ctrl+F opens the PDF's own search (the full-window reader: always; inside the editor: when the reader has focus)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return;
      if (embedded && !root.current?.contains(document.activeElement)) return;
      e.preventDefault();
      searchBox.current?.focus();
      searchBox.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [embedded]);

  // text selection → highlight toolbar
  const onMouseUp = () => {
    if (ro) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return setPending(null);
    const range = sel.getRangeAt(0);
    const pageEl = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest<HTMLElement>('.pdfpage');
    if (!pageEl) return setPending(null);
    const box = pageEl.getBoundingClientRect();
    const rects = normaliseRects([...range.getClientRects()], box);
    const quote = sel.toString();
    if (!rects.length || !quote.trim()) return setPending(null);
    const last = range.getBoundingClientRect();
    const host = scroller.current!.getBoundingClientRect();
    setPending({ page: Number(pageEl.dataset.page), rects, quote, x: last.left - host.left + scroller.current!.scrollLeft, y: last.bottom - host.top + scroller.current!.scrollTop + 6 });
  };
  const highlight = (color: string) => {
    if (!pending) return;
    const st = usePdfTools.getState().style;
    const a = addAnnOps(pid, pending.page, pending.rects, pending.quote, color, st);
    session.engine.apply(a.ops, { label: st === 'highlight' ? 'Highlight' : st === 'underline' ? 'Underline' : 'Strike through' });
    window.getSelection()?.removeAllRanges();
    setPending(null);
    setSide(true);
    setFlash(a.id);
  };

  // reader tools (comment pin, figure capture) are exclusive with the ink tools
  const tools = usePdfTools();
  useEffect(() => {
    if (inkUi.tool && usePdfTools.getState().tool) usePdfTools.getState().setTool(null);
  }, [inkUi.tool]);
  const setTool = (t: PdfTool) => {
    if (t) useInk.getState().set({ tool: null });
    tools.setTool(tools.tool === t ? null : t);
  };
  const [editAnn, setEditAnn] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<'notes' | 'outline'>('notes');
  const [capMsg, setCapMsg] = useState('');
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const onDest = (dest: unknown) => {
    if (!doc) return;
    void destPage(doc, dest).then(n => n && goto(n));
  };
  const comment = (page: number, x: number, y: number) => {
    const a = addNoteOps(pid, page, x, y);
    session.engine.apply(a.ops, { label: 'Comment on the page' });
    tools.setTool(null);
    setSide(true);
    setSideTab('notes');
    setFlash(a.id);
    setEditAnn(a.id);
  };
  const capture = (page: number, b: Box) => {
    const cv = canvases.current[page - 1];
    if (!cv) return;
    const sx = Math.round(b.x * cv.width);
    const sy = Math.round(b.y * cv.height);
    const sw = Math.max(1, Math.round(b.w * cv.width));
    const sh = Math.max(1, Math.round(b.h * cv.height));
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    out.getContext('2d')!.drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
    tools.setTool(null);
    out.toBlob(blob => {
      if (!blob) return setCapMsg('Could not capture this area.');
      const f = new File([blob], `Figure p${page}.png`, { type: 'image/png' });
      void addMediaFiles(session, pid, [f], m => setCapMsg(m.startsWith('Added') ? `Saved to the paper's Images & videos (p. ${page}).` : m));
    }, 'image/png');
  };
  const [goPage, setGoPage] = useState('');
  // Ctrl + mouse wheel / trackpad pinch: zoom
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setScale(cur => {
        const base = cur || fit;
        return Math.min(5, Math.max(0.3, +(base * (e.deltaY < 0 ? 1.1 : 1 / 1.1)).toFixed(2)));
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [fit]);

  const exportMd = () => {
    const md = annotationsMarkdown(session.engine.collections, pid);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = String(file?.path ?? 'paper').split('/').pop()!.replace(/\.pdf$/i, '') + '_highlights.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const download = () => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = String(file?.path ?? 'paper.pdf').split('/').pop()!;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className={`pdfv${embedded ? ' embedded' : ''}${tools.dark ? ' pdfv-dark' : ''}`} data-testid="pdf-viewer" ref={root}>
      <div className="pdfv-bar" role="toolbar" aria-label="PDF">
        <button type="button" className="tool" aria-pressed={thumbs} aria-label="Thumbnails" title="Thumbnails" onClick={() => setThumbs(!thumbs)}>
          <Ico icon={PanelsTopLeft} />
        </button>
        {showTitle && (
          <span className="pdfv-title" title={String(c.papers?.[pid]?.title ?? '')}>
            {String(c.papers?.[pid]?.title ?? '')}
          </span>
        )}
        <form
          className="pdfv-page"
          onSubmit={e => {
            e.preventDefault();
            const n = Number(goPage);
            if (n >= 1 && n <= sizes.length) goto(n, false);
            setGoPage('');
          }}
        >
          <input className="pdfv-go" aria-label="Page number (type to jump)" inputMode="numeric" value={goPage} placeholder={String(page)} onChange={e => setGoPage(e.target.value.replace(/\D/g, ''))} onBlur={() => setGoPage('')} />
          <span>/ {sizes.length || '…'}</span>
        </form>
        <span className="tool-sep" />
        <button type="button" className="tool" aria-label="Zoom out" onClick={() => setScale(Math.max(0.3, +(s / 1.2).toFixed(2)))}>
          −
        </button>
        <span className="pdfv-zoom">{Math.round(s * 100)} %</span>
        <button type="button" className="tool" aria-label="Zoom in" onClick={() => setScale(Math.min(5, +(s * 1.2).toFixed(2)))}>
          +
        </button>
        <button type="button" className="tool" aria-pressed={!scale} aria-label="Fit width" onClick={() => setScale(0)}>
          ↔ Fit
        </button>
        <span className="tool-sep" />
        <form
          className="pdfv-search"
          role="search"
          onSubmit={e => {
            e.preventDefault();
            step(1);
          }}
        >
          <input
            ref={searchBox}
            className="input"
            type="search"
            placeholder="Search in PDF (Ctrl+F)"
            aria-label="Search in PDF"
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                step(-1);
              }
              if (e.key === 'Escape') setQ('');
            }}
          />
          {q.trim() && (
            <span className="muted small pdfv-count" data-testid="search-count" aria-live="polite">
              {found && found.q === q.trim().toLowerCase() ? (found.hits.length ? `${hit + 1} of ${found.hits.length}` : 'No matches') : '…'}
            </span>
          )}
          {!!found?.hits.length && (
            <>
              <button type="button" className="tool" aria-label="Previous match (Shift+Enter)" onClick={() => step(-1)}>
                ↑
              </button>
              <button type="button" className="tool" aria-label="Next match (Enter)" onClick={() => step(1)}>
                ↓
              </button>
            </>
          )}
        </form>
        {!ro && (
          <>
            <span className="tool-sep" />
            <InkToolbar />
            <button type="button" className="tool" aria-pressed={tools.tool === 'comment'} aria-label="Comment on the page" title="Comment: click on the page to pin a note" onClick={() => setTool('comment')}>
              <Ico icon={MessageSquarePlus} />
            </button>
            <button type="button" className="tool" aria-pressed={tools.tool === 'capture'} aria-label="Capture a figure" title="Capture: drag a box around a figure or equation; it goes to the paper's Images & videos" onClick={() => setTool('capture')}>
              <Ico icon={Crop} />
            </button>
          </>
        )}
        <button type="button" className="tool" aria-pressed={tools.dark} aria-label="Dark pages" title="Dark pages (easier on the eyes at night)" onClick={() => tools.setDark(!tools.dark)}>
          <Ico icon={Moon} />
        </button>
        <span className="pdfv-right">
          <button type="button" className="tool" aria-pressed={side} aria-label="Highlights panel" onClick={() => setSide(!side)}>
            <Ico icon={Highlighter} /> {anns.length}
          </button>
          <button type="button" className="tool" aria-label="Download PDF" title="Download" onClick={download} disabled={!blob}>
            <Ico icon={Download} />
          </button>
          {onClose && (
            <button type="button" className="tool" aria-label="Close PDF" onClick={onClose}>
              <Ico icon={X} />
            </button>
          )}
        </span>
      </div>
      <div className="pdfv-body">
        {thumbs && doc && lib && (
          <nav className="pdfv-thumbs" aria-label="Pages">
            {sizes.map((sz, i) => (
              <Thumb key={i} doc={doc} n={i + 1} size={sz} active={page === i + 1} onClick={() => goto(i + 1)} />
            ))}
          </nav>
        )}
        {/* tabIndex: clicking the scrollbar keeps focus here, so the page never jumps back to a focused element */}
        <div className="pdfv-pages" ref={scroller} tabIndex={-1} onScroll={onScroll} onMouseUp={onMouseUp}>
          {err ? (
            <p className="form-error pdfv-msg">{err}</p>
          ) : !doc || !lib ? (
            <p className="muted pdfv-msg">Loading PDF…</p>
          ) : (
            sizes.map((sz, i) => (
              <PageView
                key={i}
                lib={lib}
                doc={doc}
                n={i + 1}
                size={sz}
                scale={s}
                query={found?.q ?? ''}
                current={cur && cur.page === i + 1 ? cur.n : -1}
                anns={anns.filter(a => a.page === i + 1)}
                flash={flash}
                onAnn={id => (setFlash(id), setSide(true))}
                refEl={el => (pageEls.current[i] = el)}
                canvasEl={el => (canvases.current[i] = el)}
                layers={
                  <>
                    <LinkLayer doc={doc} n={i + 1} onDest={onDest} />
                    {!ro && <ToolLayer tool={tools.tool} onComment={(x, y) => comment(i + 1, x, y)} onCapture={b => capture(i + 1, b)} />}
                  </>
                }
                ink={
                  <InkLayer
                    strokes={strokes.filter(k => k.page === i + 1)}
                    w={sz.w * s}
                    h={sz.h * s}
                    ink={ro ? { ...inkCfg, tool: null } : inkCfg}
                    onAdd={k => session.engine.apply(addStrokeOps({ pid, where: 'pdf', page: i + 1, ...k }).ops, { label: 'Handwriting' })}
                    onErase={(ids, pieces) => session.engine.apply(eraseOps(ids, pieces), { label: 'Erase handwriting' })}
                    target={{ pid, where: 'pdf', page: i + 1 }}
                    onChange={(ch, label) => {
                      const ops = changeOps(session.engine.collections, ch);
                      if (ops.length) session.engine.apply(ops, { label });
                    }}
                  />
                }
              />
            ))
          )}
          {pending && (
            <div className="hl-pop" style={{ left: pending.x, top: pending.y }} role="toolbar" aria-label="Highlight colour" onMouseUp={e => e.stopPropagation()}>
              <span className="hl-styles" role="radiogroup" aria-label="Mark as">
                {(
                  [
                    ['highlight', Highlighter, 'Highlight'],
                    ['underline', Underline, 'Underline'],
                    ['strike', Strikethrough, 'Strike through'],
                  ] as const
                ).map(([id, icon, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={tools.style === id} aria-label={label} title={label} onMouseDown={e => e.preventDefault()} onClick={() => tools.setStyle(id)}>
                    <Ico icon={icon} size={14} />
                  </button>
                ))}
              </span>
              {ANN_COLORS.map(col => (
                <button key={col} type="button" className="sw" aria-label={`Highlight ${col}`} style={{ background: `var(--pdf-h-${col})` }} onMouseDown={e => e.preventDefault()} onClick={() => highlight(col)} />
              ))}
              <label className="sw cpick-own" title="Your own colour" onMouseDown={e => e.stopPropagation()}>
                <ColorInput label="Highlight in your own colour" value="#ffd400" onPick={hex => highlight(hex)} />
              </label>
            </div>
          )}
        </div>
        {capMsg && (
          <p className="pdfv-toast" role="status" onClick={() => setCapMsg('')}>
            {capMsg}
          </p>
        )}
        {side && (
          <div className="pdfv-sidewrap">
            <div className="seg pdfv-sidetabs" role="tablist" aria-label="Side panel">
              <button type="button" role="tab" aria-selected={sideTab === 'notes'} onClick={() => setSideTab('notes')}>
                Highlights
              </button>
              <button type="button" role="tab" aria-selected={sideTab === 'outline'} onClick={() => setSideTab('outline')}>
                Outline
              </button>
            </div>
            {sideTab === 'notes' ? (
              <AnnPanel session={session} pid={pid} anns={anns} flash={flash} editId={editAnn} onJump={a => (setFlash(a.id), goto(a.page))} onExport={exportMd} ro={ro} />
            ) : (
              <aside className="pdfv-side">{doc ? <Outline doc={doc} onDest={onDest} /> : null}</aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PageView(props: { lib: PdfjsLib; doc: PDFDocumentProxy; n: number; size: Size; scale: number; query: string; current: number; anns: Ann[]; flash: string | null; onAnn: (id: string) => void; refEl: (el: HTMLDivElement | null) => void; ink?: ReactNode; layers?: ReactNode; canvasEl?: (el: HTMLCanvasElement | null) => void }) {
  const { lib, doc, n, size, scale, query } = props;
  const el = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const textEl = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(0);
  useEffect(() => {
    const io = new IntersectionObserver(es => es[0]?.isIntersecting && setVisible(true), { rootMargin: '800px 0px' });
    if (el.current) io.observe(el.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !canvas.current || !textEl.current) return;
    let cancelled = false;
    let task: { cancel(): void; promise: Promise<void> } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      const cv = canvas.current!;
      cv.width = Math.floor(vp.width * dpr);
      cv.height = Math.floor(vp.height * dpr);
      const ctx = cv.getContext('2d')!;
      task = page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise;
      if (cancelled) return;
      const tl = textEl.current!;
      tl.replaceChildren();
      const layer = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp });
      await layer.render();
      if (!cancelled) setDone(d => d + 1);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, scale, doc, n, lib]);
  // mark every occurrence in the text layer; the current one is scrolled to the middle
  const { current } = props;
  useEffect(() => {
    const tl = textEl.current;
    if (!tl) return;
    markHits(tl, query);
    if (current >= 0) {
      const m = tl.querySelectorAll('mark.hit')[current];
      m?.classList.add('cur');
      m?.scrollIntoView({ block: 'center' });
    }
  }, [query, current, done]);
  return (
    <div
      className="pdfpage"
      data-page={n}
      ref={x => {
        el.current = x;
        props.refEl(x);
      }}
      style={{ width: size.w * scale, height: size.h * scale, ['--scale-factor' as string]: scale }}
    >
      <canvas
        ref={x => {
          canvas.current = x;
          props.canvasEl?.(x);
        }}
        style={{ width: size.w * scale, height: size.h * scale }}
        aria-label={`Page ${n}`}
      />
      <div className="hl-layer">
        {props.anns.flatMap(a =>
          a.style === 'note' ? (
            <button
              key={a.id}
              type="button"
              className={`hl-note${props.flash === a.id ? ' flash' : ''}`}
              data-ann={a.id}
              title={a.comment || 'Comment'}
              aria-label={`Comment on page ${n}`}
              style={{ left: `${(a.rects[0]?.[0] ?? 0) * 100}%`, top: `${(a.rects[0]?.[1] ?? 0) * 100}%`, ['--c' as string]: pdfHighlight(a.color) }}
              onClick={() => props.onAnn(a.id)}
            >
              <Ico icon={MessageSquare} size={14} />
            </button>
          ) : (
            a.rects.map((r, i) => (
              <div
                key={a.id + i}
                className={`hl-rect hl-${a.style ?? 'highlight'}${props.flash === a.id ? ' flash' : ''}`}
                data-ann={a.id}
                title={a.comment || a.quote}
                style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%`, ['--c' as string]: pdfHighlight(a.color) }}
                onClick={() => props.onAnn(a.id)}
              />
            ))
          ),
        )}
      </div>
      <div className="textLayer" ref={textEl} />
      {props.layers}
      {props.ink}
    </div>
  );
}

function Thumb({ doc, n, size, active, onClick }: { doc: PDFDocumentProxy; n: number; size: Size; active: boolean; onClick: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const scale = 110 / size.w;
  useEffect(() => {
    const io = new IntersectionObserver(es => es[0]?.isIntersecting && setVisible(true), { rootMargin: '400px 0px' });
    if (cv.current) io.observe(cv.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !cv.current) return;
    let task: { cancel(): void; promise: Promise<void> } | null = null;
    void (async () => {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale });
      cv.current!.width = vp.width;
      cv.current!.height = vp.height;
      task = page.render({ canvasContext: cv.current!.getContext('2d')!, viewport: vp });
      await task.promise.catch(() => undefined);
    })();
    return () => task?.cancel();
  }, [visible, doc, n, scale]);
  return (
    <button type="button" className={`thumb${active ? ' on' : ''}`} onClick={onClick} aria-label={`Go to page ${n}`}>
      <canvas ref={cv} style={{ width: 110, height: size.h * scale }} />
      <span>{n}</span>
    </button>
  );
}

function AnnPanel({ session, pid, anns, flash, editId, onJump, onExport, ro }: { session: DbSession; pid: string; anns: Ann[]; flash: string | null; editId?: string | null; onJump: (a: Ann) => void; onExport: () => void; ro: boolean }) {
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => {
    if (editId) setEdit(editId);
  }, [editId]);
  const items = useMemo(() => anns, [anns]);
  const apply = (ops: ReturnType<typeof updateAnnOps>, label?: string) => ops.length && session.engine.apply(ops, label ? { label } : {});
  return (
    <aside className="pdfv-side" aria-label="Highlights">
      <div className="pdfv-side-h">
        <b>Highlights</b>
        <Button size="sm" variant="ghost" onClick={onExport} disabled={!items.length}>
          Export .md
        </Button>
      </div>
      {!items.length && <p className="muted small">Select text in the PDF, then pick a colour.</p>}
      <ul className="ann-list" data-testid="ann-list">
        {items.map(a => (
          <li key={a.id} className={`ann${flash === a.id ? ' flash' : ''}`}>
            <button type="button" className="ann-quote" onClick={() => onJump(a)} title="Go to highlight">
              <span className="ann-dot" style={{ background: pdfHighlight(a.color) }} />
              <span className="muted small">p. {a.page}</span> {a.style === 'note' ? <i className="muted">Comment on the page</i> : a.quote.length > 220 ? a.quote.slice(0, 218) + '…' : a.quote}
            </button>
            {edit === a.id ? (
              <textarea
                className="input ann-edit"
                autoFocus
                aria-label="Comment"
                defaultValue={a.comment}
                placeholder="Comment (Markdown + $LaTeX$)"
                onBlur={e => {
                  apply(updateAnnOps(session.engine.collections, a.id, { comment: e.target.value }), 'Highlight comment');
                  setEdit(null);
                }}
              />
            ) : a.comment ? (
              <div className="ann-comment" onClick={() => !ro && setEdit(a.id)}>
                <RichText text={a.comment} cacheKey={`${pid}::ann:${a.id}`} />
              </div>
            ) : (
              !ro && (
                <button type="button" className="linkbtn" onClick={() => setEdit(a.id)}>
                  + Comment
                </button>
              )
            )}
            {!ro && (
              <div className="ann-tools">
                <ColorPicker label="Highlight colour" value={a.color} palette={[...ANN_COLORS]} swatch={pdfHighlight} size={16} onChange={col => apply(updateAnnOps(session.engine.collections, a.id, { color: String(col) }))} />
                <button
                  type="button"
                  className="mini ann-tonote"
                  aria-label="Add this highlight to the notes (Quotes)"
                  title="Add to the notes (Quotes section)"
                  onClick={() => {
                    const cc = session.engine.collections;
                    const ops = setFieldOps(cc, pid, 'n', quoteIntoNote(fieldText(cc, pid, 'n'), a.quote, a.page, noteTemplate(cc)));
                    if (ops.length) session.engine.apply(ops, { label: 'Highlight to notes' });
                  }}
                >
                  <Ico icon={TextQuote} size={14} /> Notes
                </button>
                <button type="button" className="mini" aria-label="Delete highlight" onClick={() => apply(deleteAnnOps(session.engine.collections, a.id), 'Delete highlight')}>
                  <Ico icon={X} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

type Hit = { page: number; n: number };

/** Wrap each occurrence of `needle` in the text layer's spans in <mark class="hit">; undo the previous marks first. */
export function markHits(layer: HTMLElement, needle: string) {
  layer.querySelectorAll<HTMLElement>('span[data-orig]').forEach(sp => {
    sp.textContent = sp.dataset.orig ?? '';
    delete sp.dataset.orig;
  });
  if (!needle) return;
  layer.querySelectorAll<HTMLElement>('span').forEach(sp => {
    if (sp.children.length) return;
    const text = sp.textContent ?? '';
    const low = text.toLowerCase();
    if (!low.includes(needle)) return;
    sp.dataset.orig = text;
    const frag = document.createDocumentFragment();
    let at = 0;
    for (let k = low.indexOf(needle); k >= 0; k = low.indexOf(needle, k + needle.length)) {
      frag.append(text.slice(at, k));
      const m = document.createElement('mark');
      m.className = 'hit';
      m.textContent = text.slice(k, k + needle.length);
      frag.append(m);
      at = k + needle.length;
    }
    frag.append(text.slice(at));
    sp.replaceChildren(frag);
  });
}
