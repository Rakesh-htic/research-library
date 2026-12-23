// Pen bar (2.1, 2.12): pen (fountain · ballpoint · pencil) · highlighter · eraser (whole strokes or part), colour,
// size, and "Pencil only" for iPads. Shared by the PDF reader, the Sketch tab and the pen-notes notebook.
// The choices are remembered on this device.
import { ColorPicker } from '../../ui/ColorPicker';
import { create } from 'zustand';
import { Eraser, Feather, Hand, Highlighter, Ico, ImagePlus, LassoSelect, Pen, Pencil, PenTool, Type } from '../../ui/icons';
import { readStored } from '../../ui/stored';
import { HL_COLORS, INK_COLORS, type InkTool, type PenKind } from './ink';
import type { InkSettings } from './InkLayer';
import './ink.css';

export type EraserMode = 'stroke' | 'part';
/** Fingers on a touch screen: 'auto' = draw until an Apple Pencil / pen is used, then only scroll. */
export type Fingers = 'auto' | 'draw' | 'scroll';
type Prefs = { pen: string; hl: string; size: number; kind: PenKind; sizes: Record<PenKind | 'hl', number>; eraser: EraserMode; fingers: Fingers; penSeen: boolean };
type InkUi = Prefs & { tool: InkTool | null; set(p: Partial<Omit<InkUi, 'set'>>): void };

const KEY = 'rl-ink';
const DEFAULTS: Prefs = { pen: INK_COLORS[0]!, hl: HL_COLORS[0]!, size: 4, kind: 'fountain', sizes: { fountain: 4, ball: 3, pencil: 3, hl: 4 }, eraser: 'stroke', fingers: 'auto', penSeen: false };
const saved = readStored<Partial<Prefs>>(KEY, {});
const start: Prefs = { ...DEFAULTS, ...saved, sizes: { ...DEFAULTS.sizes, ...(saved.sizes ?? {}) } };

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
  const { pen, hl, size, kind, sizes, eraser, fingers, penSeen } = s;
  try {
    localStorage.setItem(KEY, JSON.stringify({ pen, hl, size, kind, sizes, eraser, fingers, penSeen }));
  } catch {
    /* private mode */
  }
});

/** Is "Pencil only" on? */
export const pencilOnly = (u: Pick<Prefs, 'fingers' | 'penSeen'>) => u.fingers === 'scroll' || (u.fingers === 'auto' && u.penSeen);
export const touchScreen = () => typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;

/** The settings a layer draws with. */
export function inkSettings(u: Pick<InkUi, 'tool' | 'pen' | 'hl' | 'size' | 'kind' | 'eraser' | 'fingers' | 'penSeen'>): InkSettings {
  return { tool: u.tool, color: u.tool === 'hl' ? u.hl : u.pen, size: u.tool === 'hl' ? u.size * 4 : u.size, pen: u.kind, eraser: u.eraser, pencilOnly: pencilOnly(u) };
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
          {u.tool !== 'text' && <input className="ink-size" type="range" min={1} max={12} step={1} value={u.size} aria-label="Pen size" onChange={e => u.set({ size: Number(e.target.value) })} />}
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
