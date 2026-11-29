import type { DbSession } from '../../core/sync';
import type { ModuleDef } from '../types';
import { HistoryView } from './HistoryView';
import { TrashView } from './TrashView';
import { expiredTrash, trashedDriveIds, trashOf } from './history';

/** On open: trash entries older than 30 days leave for good (their PDFs are deleted in Drive). */
async function autoClearTrash(session: DbSession) {
  const events = await session.loadHistory();
  const old = expiredTrash(trashOf(events, session.engine.collections));
  if (!old.length || session.engine.readOnly) return;
  await Promise.all(trashedDriveIds(old).map(id => session.deleteFile(id).catch(() => undefined)));
  session.engine.purge(old.map(a => a.act));
}

export const historyModule: ModuleDef = {
  id: 'history',
  views: [
    { id: 'history', label: 'History', order: 80, component: HistoryView },
    { id: 'trash', label: 'Trash', order: 85, component: TrashView },
  ],
  onOpen: session => void autoClearTrash(session).catch(() => undefined),
};
