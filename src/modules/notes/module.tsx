// Structured notes (2.0): the reader's notes pane with section tabs, and the section template setting.
// The pane (and its editor) loads on demand, so it is not part of the first download (2.11).
import { Suspense, lazy } from 'react';
import type { ModuleDef } from '../types';
import { NotesSettings } from './NotesSettings';

const NotesPane = lazy(() => import('./NotesPane').then(m => ({ default: m.NotesPane })));

export const notesModule: ModuleDef = {
  id: 'notes',
  readerPanes: [
    {
      id: 'notes',
      label: 'Notes',
      render: ({ session, pid }) => (
        <Suspense fallback={<p className="muted small">Loading notes…</p>}>
          <NotesPane key={pid} session={session} pid={pid} />
        </Suspense>
      ),
    },
  ],
  layoutSections: [{ id: 'notes', order: 13, component: NotesSettings }],
};
