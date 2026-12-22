// Left sidebar folded to an icon rail (like VS Code's Ctrl+B). Remembered on this device.
import { History, LayoutTemplate, List, Settings, Trash2, TriangleAlert, type LucideIcon } from '../ui/icons';
import { create } from 'zustand';

const KEY = 'rl-side-min';
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

export const useSidebar = create<{ min: boolean; toggle(): void }>(set => ({
  min: read(),
  toggle: () =>
    set(s => {
      try {
        localStorage.setItem(KEY, s.min ? '0' : '1');
      } catch {
        /* private mode */
      }
      return { min: !s.min };
    }),
}));

/** Rail icons of the database views (modules may set `icon` on their ViewDef). */
export const VIEW_ICONS: Record<string, LucideIcon> = { list: List, history: History, trash: Trash2, conflicts: TriangleAlert, layout: LayoutTemplate, settings: Settings };

/** The stats bar (in the list · my tags · …) above the content: off by default; ⓘ shows the same numbers. */
const STATS = 'rl-stats-bar';
export const useStatsBar = create<{ on: boolean; set(on: boolean): void }>(set => ({
  on: (() => {
    try {
      return localStorage.getItem(STATS) === '1';
    } catch {
      return false;
    }
  })(),
  set: on => {
    try {
      localStorage.setItem(STATS, on ? '1' : '0');
    } catch {
      /* private mode */
    }
    set({ on });
  },
}));
