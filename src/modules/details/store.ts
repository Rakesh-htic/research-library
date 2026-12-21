import { create } from 'zustand';

/** The paper shown in the Details panel (right of the list). */
export const useDetails = create<{ pid: string | null; open(pid: string): void; close(): void }>(set => ({
  pid: null,
  open: pid => set({ pid }),
  close: () => set({ pid: null }),
}));
