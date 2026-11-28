import type { ModuleDef } from '../types';
import { HistoryView } from './HistoryView';
import { TrashView } from './TrashView';

export const historyModule: ModuleDef = {
  id: 'history',
  views: [
    { id: 'history', label: 'History', order: 80, component: HistoryView },
    { id: 'trash', label: 'Trash', order: 85, component: TrashView },
  ],
};
