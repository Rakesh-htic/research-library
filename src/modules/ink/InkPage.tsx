// One pen-note page: printed paper (dots · lines · grid · blank, in mm of an A4 page) with the ink on top.
// Off screen, a page shows only its paper (fast with many pages).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DbSession } from '../../core/sync';
import { InkLayer, type InkSettings } from './InkLayer';
import { PAGE_MM, addStrokeOps, eraseOps, type PaperStyle, type Stroke } from './ink';

export function InkPage(props: {
  session: DbSession;
  pid: string;
  n: number;
  w: number;
  ratio: number;
  paper: PaperStyle;
  strokes: Stroke[];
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
  useEffect(() => {
    const el = box.current;
    if (!el || !props.root || typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver(es => setNear(es.some(e => e.isIntersecting)), { root: props.root, rootMargin: '150% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [props.root]);
  return (
    <div ref={box} className={`sk-page paper-${props.paper}${props.className ? ' ' + props.className : ''}`} style={{ width: w, height: h, ['--mm' as string]: `${w / PAGE_MM}px` }} data-page={n}>
      {near && (
        <InkLayer
          strokes={props.strokes}
          w={w}
          h={h}
          ink={props.ink}
          onAdd={k => session.engine.apply(addStrokeOps({ pid, where: 'sketch', page: n, ...k }).ops, { label: 'Pen notes' })}
          onErase={(ids, pieces) => session.engine.apply(eraseOps(ids, pieces), { label: 'Erase pen notes' })}
        />
      )}
      {props.children}
    </div>
  );
}
