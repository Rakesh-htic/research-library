// UI state of the paper list for the open database: search, filters, sort, page.
import { create } from 'zustand';
import { emptyFilters, type ListFilters, type Sort } from './filters';

type ListUi = {
  dbId: string;
  q: string;
  filters: ListFilters;
  sort: Sort;
  page: number;
  /** Paper ids currently shown (filtered + sorted), for bulk actions and the editor's Prev/Next. */
  shown: string[];
  /** Saved view applied (id), '' when the search / filters were changed by hand. */
  activeView: string;
  applyView(id: string, q: string, f: ListFilters): void;
  reset(dbId: string): void;
  setQ(q: string): void;
  setFilters(patch: Partial<ListFilters>): void;
  clearFilters(): void;
  sortBy(key: string): void;
  setPage(p: number): void;
  setShown(ids: string[]): void;
};

export const useList = create<ListUi>(set => ({
  dbId: '',
  q: '',
  filters: emptyFilters(),
  sort: { key: 'date', dir: -1 },
  page: 0,
  shown: [],
  activeView: '',
  applyView: (id, q, f) => set({ activeView: id, q, filters: { ...emptyFilters(), ...f }, page: 0 }),
  reset: dbId => set(s => (s.dbId === dbId ? s : { dbId, q: '', filters: emptyFilters(), sort: { key: 'date', dir: -1 }, page: 0, shown: [], activeView: '' })),
  setQ: q => set(s => (s.q === q ? s : { q, page: 0, activeView: '' })),
  setFilters: patch => set(s => ({ filters: { ...s.filters, ...patch }, page: 0, activeView: '' })),
  clearFilters: () => set({ filters: emptyFilters(), page: 0, activeView: '' }),
  // same key flips direction; date starts newest-first, everything else A→Z
  sortBy: key => set(s => ({ sort: s.sort.key === key ? { key, dir: (s.sort.dir * -1) as 1 | -1 } : { key, dir: key === 'date' ? -1 : 1 }, page: 0 })),
  setPage: page => set({ page }),
  setShown: shown => set({ shown }),
}));

/** Toggle a value in an array (chip helpers). */
export const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
