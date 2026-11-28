import type { ModuleDef } from '../types';
import { ColumnsView } from './ColumnsView';

export const columnsModule: ModuleDef = {
  id: 'columns',
  collections: ['coldefs', 'colvals'],
  views: [{ id: 'columns', label: 'My columns', order: 40, component: ColumnsView, count: c => Object.keys(c.coldefs ?? {}).length }],
};
