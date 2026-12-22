// Pen toolbar: pen · highlighter · eraser (click again to stop), colour, size. Shared by the PDF reader and sketch pages.
import { create } from 'zustand';
import { Eraser, Highlighter, Ico, PenTool } from '../../ui/icons';
import { HL_COLORS, INK_COLORS, type InkTool } from './ink';
import type { InkSettings } from './InkLayer';

type InkUi = { tool: InkTool | null; pen: string; hl: string; size: number; set(p: Partial<Omit<InkUi, 'set'>>): void };
export const useInk = create<InkUi>(set => ({ tool: null, pen: INK_COLORS[0]!, hl: HL_COLORS[0]!, size: 4, set: p => set(p) }));

/** The settings a layer draws with. */
export function inkSettings(u: Pick<InkUi, 'tool' | 'pen' | 'hl' | 'size'>): InkSettings {
  return { tool: u.tool, color: u.tool === 'hl' ? u.hl : u.pen, size: u.tool === 'hl' ? u.size * 4 : u.size };
}

export function InkToolbar() {
  const u = useInk();
  const pick = (t: InkTool) => u.set({ tool: u.tool === t ? null : t });
  const colors = u.tool === 'hl' ? HL_COLORS : INK_COLORS;
  const cur = u.tool === 'hl' ? u.hl : u.pen;
  return (
    <span className="inkbar" role="toolbar" aria-label="Handwriting">
      <button type="button" className="tool" aria-pressed={u.tool === 'pen'} aria-label="Pen" title="Pen (write or draw)" onClick={() => pick('pen')}>
        <Ico icon={PenTool} />
      </button>
      <button type="button" className="tool" aria-pressed={u.tool === 'hl'} aria-label="Highlighter pen" title="Highlighter pen" onClick={() => pick('hl')}>
        <Ico icon={Highlighter} />
      </button>
      <button type="button" className="tool" aria-pressed={u.tool === 'eraser'} aria-label="Eraser" title="Eraser (wipe over strokes)" onClick={() => pick('eraser')}>
        <Ico icon={Eraser} />
      </button>
      {u.tool && u.tool !== 'eraser' && (
        <>
          <span role="radiogroup" aria-label="Ink colour" className="inkbar">
            {colors.map(col => (
              <button key={col} type="button" role="radio" aria-checked={cur === col} aria-label={`Colour ${col}`} className="ink-sw" style={{ background: col }} onClick={() => u.set(u.tool === 'hl' ? { hl: col } : { pen: col })} />
            ))}
          </span>
          <input className="ink-size" type="range" min={1} max={12} step={1} value={u.size} aria-label="Pen size" onChange={e => u.set({ size: Number(e.target.value) })} />
        </>
      )}
    </span>
  );
}
