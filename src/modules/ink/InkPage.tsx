// One pen-note page: printed paper (dots · lines · grid · blank, in mm of an A4 page) with the ink on top,
// and (2.13) text boxes and images. Off screen, a page shows only its paper (fast with many pages).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DbSession } from '../../core/sync';
import { useBlobUrl } from '../media/MediaSection';
import { InkLayer, type InkSettings } from './InkLayer';
import { PAGE_MM, addStrokeOps, changeOps, eraseOps, type InkItem, type PaperStyle, type Stroke } from './ink';

const TEXT_SIZE = 16; // px on a 600 px wide page
const TEXT_W = 0.45; // of the page width

function PageImage({ session, it, w, h }: { session: DbSession; it: InkItem; w: number; h: number }) {
  const driveId = it.media ? String(session.engine.collections.media?.[it.media]?.driveId ?? '') : '';
  const { url } = useBlobUrl(session, driveId || undefined);
  const [x, y, bw, bh] = [it.x * w, it.y * h, it.w * w, it.h * h];
  return url ? <image href={url} x={x} y={y} width={bw} height={bh} preserveAspectRatio="xMidYMid meet" /> : <rect className="ink-imgwait" x={x} y={y} width={bw} height={bh} />;
}
export function PageText({ it, w, h }: { it: InkItem; w: number; h: number }) {
  return (
    <foreignObject x={it.x * w} y={it.y * h} width={it.w * w} height={Math.max(it.h * h, 10)} style={{ overflow: 'visible' }}>
      <p className="ink-tx" style={{ fontSize: ((it.size ?? TEXT_SIZE) * w) / 600, color: it.color ?? '#1f2328' }}>
        {it.text}
      </p>
    </foreignObject>
  );
}

export function InkPage(props: {
  session: DbSession;
  pid: string;
  n: number;
  w: number;
  ratio: number;
  paper: PaperStyle;
  strokes: Stroke[];
  items?: InkItem[];
  ink: InkSettings;
  /** element to watch for "on screen" (the scrolling box); none = always drawn */
  root?: HTMLElement | null;
  children?: ReactNode;
  className?: string;
}) {
  const { session, pid, n, w } = props;
  const h = Math.round(w * props.ratio);
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(!props.root);
  const [edit, setEdit] = useState<InkItem | { x: number; y: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !props.root || typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver(es => setNear(es.some(e => e.isIntersecting)), { root: props.root, rootMargin: '150% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [props.root]);
  useEffect(() => {
    if (props.ink.tool !== 'text') setEdit(null);
  }, [props.ink.tool]);
  const items = props.items ?? [];
  const editing = edit && 'id' in edit ? edit : null;
  const apply = (ops: ReturnType<typeof changeOps>, label: string) => ops.length && session.engine.apply(ops, { label });

  return (
    <div ref={box} className={`sk-page paper-${props.paper}${props.className ? ' ' + props.className : ''}`} style={{ width: w, height: h, ['--mm' as string]: `${w / PAGE_MM}px` }} data-page={n}>
      {near && (
        <InkLayer
          strokes={props.strokes}
          items={editing ? items.filter(b => b.id !== editing.id) : items}
          w={w}
          h={h}
          ink={props.ink}
          target={{ pid, where: 'sketch', page: n }}
          renderItem={(it, pw, ph) => (it.kind === 'image' ? <PageImage session={session} it={it} w={pw} h={ph} /> : <PageText it={it} w={pw} h={ph} />)}
          onAdd={k => session.engine.apply(addStrokeOps({ pid, where: 'sketch', page: n, ...k }).ops, { label: 'Pen notes' })}
          onErase={(ids, pieces) => session.engine.apply(eraseOps(ids, pieces), { label: 'Erase pen notes' })}
          onChange={(ch, label) => apply(changeOps(session.engine.collections, ch), label)}
          onText={at => setEdit(at)}
        />
      )}
      {edit && (
        <TextEditor
          key={'id' in edit ? edit.id : `${edit.x},${edit.y}`}
          start={edit}
          w={w}
          h={h}
          color={props.ink.color}
          onClose={() => setEdit(null)}
          onDone={(text, height) => {
            const c = session.engine.collections;
            if ('id' in edit) {
              if (!text.trim()) return apply(changeOps(c, { delItems: [edit.id] }), 'Delete text');
              if (text !== edit.text || Math.abs(height - edit.h) > 0.001) apply(changeOps(c, { setItems: [{ ...edit, text, h: height }] }), 'Edit text');
            } else if (text.trim()) {
              const x = Math.min(edit.x, 1 - TEXT_W);
              apply(changeOps(c, { addItems: [{ pid, where: 'sketch', page: n, kind: 'text', x, y: edit.y, w: TEXT_W, h: height, text, color: props.ink.color, size: TEXT_SIZE }] }), 'Add text');
            }
          }}
        />
      )}
      {props.children}
    </div>
  );
}

/** Typing a text box: Esc or a tap elsewhere finishes; empty text removes it. Always saved when it closes. */
function TextEditor({ start, w, h, color, onDone, onClose }: { start: InkItem | { x: number; y: number }; w: number; h: number; color: string; onDone: (text: string, h: number) => void; onClose: () => void }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const it = 'id' in start ? start : null;
  const size = ((it?.size ?? TEXT_SIZE) * w) / 600;
  const [text, setText] = useState(it?.text ?? '');
  const latest = useRef({ text, onDone });
  latest.current = { text, onDone };
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    latest.current.onDone(latest.current.text, (ta.current?.scrollHeight ?? size * 1.4) / h);
  };
  // replaced by another text box, or the tool changed: save
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => finish, []);
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.focus();
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const x = it ? it.x : Math.min(start.x, 1 - TEXT_W);
  return (
    <textarea
      ref={ta}
      className="ink-txedit"
      aria-label="Text on the page"
      value={text}
      rows={1}
      style={{ left: x * w, top: start.y * h, width: (it?.w ?? TEXT_W) * w, fontSize: size, color: it?.color ?? color }}
      onChange={e => setText(e.target.value)}
      onBlur={() => (finish(), onClose())}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish();
          onClose();
        }
      }}
    />
  );
}
