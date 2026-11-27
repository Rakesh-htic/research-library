import type { ModuleDef } from '../types';
import { TagsView } from './TagsView';

export const tagsModule: ModuleDef = {
  id: 'tags',
  collections: ['tagdefs', 'papertags', 'autotagdefs'],
  views: [{ id: 'tags', label: 'My tags', order: 30, component: TagsView, count: c => Object.keys(c.tagdefs ?? {}).length }],
};
