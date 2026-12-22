// Structured notes (2.0): the reader's notes pane with section tabs, and the section template setting.
import type { ModuleDef } from '../types';
import { NotesPane } from './NotesPane';
import { NotesSettings } from './NotesSettings';

export const notesModule: ModuleDef = {
  id: 'notes',
  readerPanes: [{ id: 'notes', label: 'Notes', render: ({ session, pid }) => <NotesPane key={pid} session={session} pid={pid} /> }],
  settingsSections: [{ id: 'notes', order: 13, component: NotesSettings }],
};
