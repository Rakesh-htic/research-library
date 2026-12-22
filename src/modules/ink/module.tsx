// Handwriting (2.1): ink on PDF pages (pen tools in the reader) and sketch pages beside the notes.
import type { ModuleDef } from '../types';
import { SketchPad } from './SketchPad';

export const inkModule: ModuleDef = {
  id: 'ink',
  collections: ['inks', 'sketches'],
  noteTabs: [{ id: 'sketch', label: 'Sketch', order: 10, render: ({ session, pid }) => <SketchPad session={session} pid={pid} /> }],
};
