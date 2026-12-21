// Look per device (localStorage): mode light | dark | system, and a preset (themes/*.css).
// Applied to <html data-theme data-preset> before the first paint (main.tsx).
import { create } from 'zustand';

export type Mode = 'system' | 'light' | 'dark';
export const PRESETS: { id: string; label: string }[] = [
  { id: '', label: 'Atelier (default)' },
  { id: 'blue', label: 'Calm blue (1.x)' },
  { id: 'teal', label: 'Teal (desktop app)' },
  { id: 'paper', label: 'Paper (warm, for reading)' },
  { id: 'contrast', label: 'High contrast' },
];

const get = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const put = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

export function applyTheme(mode: Mode, preset: string) {
  const h = document.documentElement;
  if (mode === 'system') h.removeAttribute('data-theme');
  else h.setAttribute('data-theme', mode);
  if (preset) h.setAttribute('data-preset', preset);
  else h.removeAttribute('data-preset');
}

type ThemeUi = { mode: Mode; preset: string; setMode(m: Mode): void; setPreset(p: string): void; cycle(): void };
export const useTheme = create<ThemeUi>((set, g) => ({
  mode: get('rl-theme', 'system') as Mode,
  preset: get('rl-preset', ''),
  setMode: mode => {
    put('rl-theme', mode);
    applyTheme(mode, g().preset);
    set({ mode });
  },
  setPreset: preset => {
    put('rl-preset', preset);
    applyTheme(g().mode, preset);
    set({ preset });
  },
  cycle: () => g().setMode(({ system: 'light', light: 'dark', dark: 'system' } as const)[g().mode]),
}));

export const initTheme = () => applyTheme(useTheme.getState().mode, useTheme.getState().preset);
