import type { ModuleDef } from '../types';
import { Stickies } from './Stickies';

export const stickiesModule: ModuleDef = {
  id: 'stickies',
  collections: ['stickies'],
  listPanels: [{ id: 'stickies', order: 10, render: ({ session }) => <Stickies session={session} /> }],
};
