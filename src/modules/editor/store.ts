import { create } from 'zustand';

type EditorUi = { pid: string | null; field: string; open(pid: string, field?: string): void; setField(f: string): void; close(): void };

export const useEditor = create<EditorUi>(set => ({
  pid: null,
  field: 'n',
  open: (pid, field = 'n') => set({ pid, field }),
  setField: field => set({ field }),
  close: () => set({ pid: null }),
}));
