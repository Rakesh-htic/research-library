// Sharing (2.6): share a database with your group through Google Drive; open what others shared.
import type { ModuleDef } from '../types';
import { SharePanel } from './SharePanel';
import { SharedWithMe } from './SharedWithMe';
import './sharing.css';

export const sharingModule: ModuleDef = {
  id: 'sharing',
  settingsSections: [{ id: 'sharing', order: 5, component: SharePanel }],
  homeSections: [{ id: 'shared-with-me', order: 10, component: SharedWithMe }],
};
