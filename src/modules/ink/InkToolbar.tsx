// Pen bar (2.1, 2.12): pen (fountain · ballpoint · pencil) · highlighter · eraser (whole strokes or part), colour,
// size, and "Pencil only" for iPads. Shared by the PDF reader, the Sketch tab and the pen-notes notebook.
// The choices are remembered on this device.
import { ColorPicker } from '../../ui/ColorPicker';
import { create } from 'zustand';
import { Eraser, Feather, Hand, Highlighter, Ico, ImagePlus, LassoSelect, Pen, Pencil, PenTool, Shapes, Type } from '../../ui/icons';

/** px on a 600 px wide page (= 210 mm) → mm, for titles */
const mm = (v: number) => ((v * 210) / 600).toFixed(1);
import { readStored } from '../../ui/stored';
import { HL_COLORS, INK_COLORS, type InkTool, type PenKind } from './ink';
import type { InkSettings } from './InkLayer';
import './ink.css';

export type EraserMode = 'stroke' | 'part';
/** Fingers on a touch screen: 'auto' = draw until an Apple Pencil / pen is used, then only scroll. */
export type Fingers = 'auto' | 'draw' | 'scroll';
type Prefs = { pen: string; hl: string; size: number; kind: PenKind; sizes: Record<PenKind | 'hl', number>; eraser: EraserMode; fingers: Fingers; penSeen: boolean; shapes: boolean; v?: number };
type InkUi = Prefs & { tool: InkTool | null; set(p: Partial<Omit<InkUi, 'set'>>): void };

const KEY = 'rl-ink';
// Sizes are px on a 600 px wide page = 210 mm, so 1 ≈ 0.35 mm. 2.13.1 (iPad feedback): finer default pens,
// like a 0.5 mm pen (was 4 ≈ 1.4 mm); three presets per pen.
const DEFAULTS: Prefs = { pen: INK_COLORS[0]!, hl: HL_COLORS[0]!, size: 1.6, kind: 'fountain', sizes: { fountain: 1.6, ball: 1.4, pencil: 1.4, hl: 4 }, eraser: 'stroke', fingers: 'auto', penSeen: false, shapes: true, v: 2 };
export const PRESETS: Record<PenKind | 'hl', [number, number, number]> = { fountain: [1, 1.6, 2.6], ball: [0.9, 1.4, 2.2], pencil: [0.9, 1.4, 2.2], hl: [3, 4, 6] };
const saved = readStored<Partial<Prefs>>(KEY, {});
// saved before 2.13.1: keep colours and choices, take the new finer pen sizes
const start: Prefs = { ...DEFAULTS, ...saved, sizes: saved.v === 2 ? { ...DEFAULTS.sizes, ...(saved.sizes ?? {}) } : { ...DEFAULTS.sizes, hl: saved.sizes?.hl ?? DEFAULTS.sizes.hl }, v: 2 };
start.size = start.sizes[start.kind];

export const useInk = create<InkUi>(set => ({
  ...start,
  tool: null,
  set: p =>
    set(s => {
      const n = { ...s, ...p };
      // the size slider is per pen kind (and the highlighter)
      if (p.size !== undefined) n.sizes = { ...s.sizes, [s.tool === 'hl' ? 'hl' : n.kind]: p.size };
      if (p.kind !== undefined || p.tool !== undefined) n.size = n.sizes[n.tool === 'hl' ? 'hl' : n.kind];
      return n;
    }),
}));
useInk.subscribe(s => {
  const { pen, hl, size, kind, sizes, eraser, fingers, penSeen, shapes } = s;
  try {
    localStorage.setItem(KEY, JSON.stringify({ pen, hl, size, kind, sizes, eraser, fingers, penSeen, shapes, v: 2 }));
  } catch {
    /* private mode */
  }
});

/** Is "Pencil only" on? */
export const pencilOnly = (u: Pick<Prefs, 'fingers' | 'penSeen'>) => u.fingers === 'scroll' || (u.fingers === 'auto' && u.penSeen);
export const touchScreen = () => typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;

/** The settings a layer draws with. */
export function inkSettings(u: Pick<InkUi, 'tool' | 'pen' | 'hl' | 'size' | 'kind' | 'eraser' | 'fingers' | 'penSeen'> & { shapes?: boolean }): InkSettings {
  return { tool: u.tool, color: u.tool === 'hl' ? u.hl : u.pen, size: u.tool === 'hl' ? u.size * 4 : u.size, pen: u.kind, eraser: u.eraser, pencilOnly: pencilOnly(u), shapes: u.shapes !== false };
}

const KINDS: { id: PenKind; label: string; icon: typeof Pen }[] = [
  { id: 'fountain', label: 'Fountain pen', icon: PenTool },
  { id: 'ball', label: 'Ballpoint', icon: Pen },
  { id: 'pencil', label: 'Pencil', icon: Pencil },
];

export function InkToolbar({ pencilSwitch, pages, onImage }: { /** show "Pencil only" even without a touch screen */ pencilSwitch?: boolean; /** pen-note pages: lasso and text tools (2.13) */ pages?: boolean; /** insert an image (2.13) */ onImage?: () => void } = {}) {
  const u = useInk();
  const pick = (t: InkTool) => u.set({ tool: u.tool === t ? null : t });
  const colors = u.tool === 'hl' ? HL_COLORS : INK_COLORS;
  const cur = u.tool === 'hl' ? u.hl : u.pen;
  const only = pencilOnly(u);
  const PenIcon = KINDS.find(k => k.id === u.kind)?.icon ?? PenTool;
  return (
    <span className="inkbar" role="toolbar" aria-label="Handwriting">
      <button type="button" className="tool" aria-pressed={u.tool === 'pen'} aria-label="Pen" title="Pen (write or draw)" onClick={() => pick('pen')}>
        <Ico icon={PenIcon} />
      </button>
      <button type="button" className="tool" aria-pressed={u.tool === 'hl'} aria-label="Highlighter pen" title="Highlighter pen" onClick={() => pick('hl')}>
        <Ico icon={Highlighter} />
      </button>
      <button type="button" className="tool" aria-pressed={u.tool === 'eraser'} aria-label="Eraser" title="Eraser (wipe over strokes)" onClick={() => pick('eraser')}>
        <Ico icon={Eraser} />
      </button>
      <button type="button" className="tool" aria-pressed={u.tool === 'lasso'} aria-label="Lasso" title="Lasso: circle ink to move, resize, recolour, copy or delete it" onClick={() => pick('lasso')}>
        <Ico icon={LassoSelect} />
      </button>
      {pages && (
        <button type="button" className="tool" aria-pressed={u.tool === 'text'} aria-label="Text" title="Text: tap the page to type" onClick={() => pick('text')}>
          <Ico icon={Type} />
        </button>
      )}
      {onImage && (
        <button type="button" className="tool" aria-label="Add image" title="Add an image to this page" onClick={onImage}>
          <Ico icon={ImagePlus} />
        </button>
      )}
      {u.tool === 'pen' && (
        <span className="ink-seg" role="radiogroup" aria-label="Pen type">
          {KINDS.map(k => (
            <button key={k.id} type="button" role="radio" aria-checked={u.kind === k.id} aria-label={k.label} title={k.label} onClick={() => u.set({ kind: k.id })}>
              <Ico icon={k.icon} size={14} />
            </button>
          ))}
        </span>
      )}
      {u.tool === 'eraser' && (
        <span className="ink-seg" role="radiogroup" aria-label="Eraser type">
          <button type="button" role="radio" aria-checked={u.eraser === 'stroke'} title="Rub over a stroke to remove all of it" onClick={() => u.set({ eraser: 'stroke' })}>
            Whole
          </button>
          <button type="button" role="radio" aria-checked={u.eraser === 'part'} title="Remove only the part you rub over" onClick={() => u.set({ eraser: 'part' })}>
            Part
          </button>
        </span>
      )}
      {u.tool && (u.tool === 'pen' || u.tool === 'hl' || u.tool === 'text') && (
        <>
          <ColorPicker label="Ink colour" value={cur} palette={colors} size={18} onChange={col => u.set(u.tool === 'hl' ? { hl: String(col) } : { pen: String(col) })} />
          {u.tool !== 'text' && (
            <>
              <span className="ink-seg ink-sizes" role="radiogroup" aria-label="Pen width">
                {PRESETS[u.tool === 'hl' ? 'hl' : u.kind].map((v, i) => (
                  <button key={v} type="button" role="radio" aria-checked={Math.abs(u.size - v) < 0.01} aria-label={['Fine', 'Medium', 'Bold'][i]} title={`${['Fine', 'Medium', 'Bold'][i]} (${mm(u.tool === 'hl' ? v * 4 : v)} mm)`} onClick={() => u.set({ size: v })}>
                    <span className="ink-dot" style={{ width: 4 + i * 3, height: 4 + i * 3 }} />
                  </button>
                ))}
              </span>
              <input className="ink-size" type="range" min={0.5} max={u.tool === 'hl' ? 10 : 6} step={0.1} value={u.size} aria-label="Pen size" title={`${mm(u.tool === 'hl' ? u.size * 4 : u.size)} mm`} onChange={e => u.set({ size: Number(e.target.value) })} />
              <button type="button" className="tool ink-shapes" aria-pressed={u.shapes} aria-label="Snap shapes" title={u.shapes ? 'Hold the pen still at the end of a stroke to snap a clean shape (on)' : 'Shape snapping is off'} onClick={() => u.set({ shapes: !u.shapes })}>
                <Ico icon={Shapes} size={15} />
              </button>
            </>
          )}
        </>
      )}
      {(pencilSwitch || touchScreen() || u.penSeen) && (
        <button
          type="button"
          className="tool ink-only"
          aria-pressed={only}
          aria-label="Pencil only"
          title={only ? 'Pencil only: fingers scroll and zoom (tap to let fingers draw)' : 'Fingers draw (tap so only the Pencil draws)'}
          onClick={() => u.set({ fingers: only ? 'draw' : 'scroll' })}
        >
          <Ico icon={only ? Feather : Hand} size={14} /> <span className="ink-only-t">{only ? 'Pencil only' : 'Fingers draw'}</span>
        </button>
      )}
    </span>
  );
}
