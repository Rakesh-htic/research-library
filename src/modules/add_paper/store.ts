import { create } from 'zustand';
import type { Candidate } from './lookup';

export type Item = { key: string; q: string; c: Candidate[]; sel: number; on: boolean; state: 'busy' | 'ok' | 'none' | 'manual'; file?: { name: string }; after?: (pid: string) => void };

type AddUi = {
  open: boolean;
  items: Item[];
  setOpen(o: boolean): void;
  setItems(f: (items: Item[]) => Item[]): void;
  /** Other modules (PDF ingest) push a card to check, then open the panel. */
  review(item: Omit<Item, 'key'>): void;
};
let n = 0;
export const newKey = () => 'i' + ++n;

export const useAddPaper = create<AddUi>(set => ({
  open: false,
  items: [],
  setOpen: open => set({ open }),
  setItems: f => set(s => ({ items: f(s.items) })),
  review: item => set(s => ({ open: true, items: [...s.items, { ...item, key: newKey() }] })),
}));
