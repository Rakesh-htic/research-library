import { create } from 'zustand';

/** Which paper's PDF is open in the full viewer; `jump` scrolls to a page / annotation. */
type ViewerUi = { pid: string | null; jump: { page: number; ann?: string } | null; open(pid: string, page?: number): void; close(): void; goto(page: number, ann?: string): void };
export const usePdfViewer = create<ViewerUi>(set => ({
  pid: null,
  jump: null,
  open: (pid, page) => set({ pid, jump: page ? { page } : null }),
  close: () => set({ pid: null, jump: null }),
  goto: (page, ann) => set({ jump: { page, ...(ann ? { ann } : {}) } }),
}));
