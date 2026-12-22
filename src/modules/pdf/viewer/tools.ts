// Reader tools that are not ink: pin a comment, capture a figure; dark pages. (Ink tools live in useInk.)
import { create } from 'zustand';

export type PdfTool = 'comment' | 'capture' | null;
const DARK = 'rl-pdf-dark';
const read = () => {
  try {
    return localStorage.getItem(DARK) === '1';
  } catch {
    return false;
  }
};
export const usePdfTools = create<{ tool: PdfTool; dark: boolean; style: 'highlight' | 'underline' | 'strike'; setTool(t: PdfTool): void; setDark(d: boolean): void; setStyle(s: 'highlight' | 'underline' | 'strike'): void }>(set => ({
  tool: null,
  dark: read(),
  style: 'highlight',
  setTool: tool => set({ tool }),
  setDark: dark => {
    try {
      localStorage.setItem(DARK, dark ? '1' : '0');
    } catch {
      /* private mode */
    }
    set({ dark });
  },
  setStyle: style => set({ style }),
}));
