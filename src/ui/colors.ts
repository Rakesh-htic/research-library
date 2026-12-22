// Colours chosen by the user: a palette index 0..7 (theme-aware tokens --tag-N-*) or any "#rrggbb".
// Custom colours are mixed with the theme's surface / text so labels stay readable in light and dark.
import type { CSSProperties } from 'react';

export type Color = number | string;
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const idx = (c: Color) => (typeof c === 'number' && c >= 0 && c <= 7 ? c : 0);

/** Tag / status / flag chip: soft background + readable text. */
export function chipStyle(c: Color): CSSProperties {
  if (isHex(c)) return { background: `color-mix(in srgb, ${c} 22%, var(--surface))`, color: `color-mix(in srgb, ${c} 42%, var(--fg))` };
  return { background: `var(--tag-${idx(c)}-bg)`, color: `var(--tag-${idx(c)}-fg)` };
}
/** A strong dot / bar of the colour. */
export const dotColor = (c: Color): string => (isHex(c) ? c : `var(--tag-${idx(c)}-fg)`);
/** A soft fill (sticky notes): palette bg, or the custom colour mixed into the surface. */
export const softFill = (c: Color): string => (isHex(c) ? `color-mix(in srgb, ${c} 30%, var(--surface))` : `var(--tag-${idx(c)}-bg)`);
/** PDF highlight: named (yellow, green, …) or custom hex. Same on white pages in every theme. */
export const pdfHighlight = (name: string): string => (isHex(name) ? name : `var(--pdf-h-${name})`);
