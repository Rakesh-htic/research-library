// Images & videos (2.2): a section of the paper's Details panel; files in Drive's media/ folder or YouTube / Vimeo links.
import type { ModuleDef } from '../types';
import { MediaSection } from './MediaSection';

export const mediaModule: ModuleDef = {
  id: 'media',
  collections: ['media'],
  detailsSections: [{ id: 'media', label: 'Media', order: 30, render: ({ session, pid }) => <MediaSection key={pid} session={session} pid={pid} /> }],
};
