// Left sidebar folded to an icon rail (like VS Code's Ctrl+B). Remembered on this device.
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
export const VIEW_ICONS: Record<string, string> = { list: '☰', history: '🕘', trash: '🗑', conflicts: '⚠', settings: '⚙' };
