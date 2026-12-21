import { create } from 'zustand';
import { currentDbId, dbHref, navigate, pdfHref } from '../../router';

/** The PDF reader lives at #/db/<id>/pdf/<paperId> (Back closes it; Ctrl+click opens a tab). `jump` scrolls to a page / annotation. */
type ViewerUi = { jump: { page: number; ann?: string } | null; open(pid: string, page?: number): void; close(): void; goto(page: number, ann?: string): void };
let cameFromApp = false;
export const usePdfViewer = create<ViewerUi>(set => ({
  jump: null,
  open: (pid, page) => {
    set({ jump: page ? { page } : null });
    const db = currentDbId();
    if (!db) return;
    cameFromApp = true;
    navigate(pdfHref(db, pid));
  },
  close: () => {
    set({ jump: null });
    // opened from inside the app → go back (keeps the list where it was); a fresh tab → the list
    if (cameFromApp && history.length > 1) {
      cameFromApp = false;
      history.back();
    } else navigate(dbHref(currentDbId() || '', 'list'));
  },
  goto: (page, ann) => set({ jump: { page, ...(ann ? { ann } : {}) } }),
}));
