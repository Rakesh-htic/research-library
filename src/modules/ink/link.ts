// The pen-notes notebook lives at #/db/<id>/notebook/<paperId> (Back closes it).
import { currentDbId, dbHref, navigate } from '../../router';

export const notebookHref = (db: string, pid: string) => `${dbHref(db, 'notebook')}/${encodeURIComponent(pid)}`;
let cameFromApp = false;
export function openNotebook(pid: string) {
  const db = currentDbId();
  if (!db) return;
  cameFromApp = true;
  navigate(notebookHref(db, pid));
}
export function closeNotebook() {
  if (cameFromApp && history.length > 1) {
    cameFromApp = false;
    history.back();
  } else navigate(dbHref(currentDbId() || '', 'list'));
}
