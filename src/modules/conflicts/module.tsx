import type { ModuleDef } from '../types';
import { ConflictsView } from './ConflictsView';

export const conflictsModule: ModuleDef = {
  id: 'conflicts',
  collections: ['conflicts'],
  views: [{ id: 'conflicts', label: 'Conflicts', order: 86, component: ConflictsView, count: c => Object.keys(c.conflicts ?? {}).length, hideWhenEmpty: true }],
};
