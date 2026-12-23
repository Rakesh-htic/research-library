// Handwriting (2.1): ink on PDF pages (pen tools in the reader) and pen-note pages beside the notes.
// 2.12: the full-window notebook (#/db/<id>/notebook/<paperId>) and "Pen notes" in the paper panel.
// The pages and the notebook load on demand.
import { Suspense, lazy } from 'react';
import type { ModuleDef } from '../types';
import { PenNotesSection } from './PenNotesSection';

const SketchPad = lazy(() => import('./SketchPad').then(m => ({ default: m.SketchPad })));
const Notebook = lazy(() => import('./Notebook').then(m => ({ default: m.Notebook })));
const loading = <p className="muted small">Loading pen notes…</p>;

export const inkModule: ModuleDef = {
  id: 'ink',
  collections: ['inks', 'sketches'],
  noteTabs: [
    {
      id: 'sketch',
      label: 'Pen notes',
      order: 10,
      render: ({ session, pid }) => (
        <Suspense fallback={loading}>
          <SketchPad session={session} pid={pid} />
        </Suspense>
      ),
    },
  ],
  detailsSections: [{ id: 'pen', order: 65, label: 'Pen notes', render: ({ session, pid }) => <PenNotesSection session={session} pid={pid} /> }],
  pages: [
    {
      id: 'notebook',
      crumb: 'Pen notes',
      title: ({ session, arg }) => `Pen notes: ${String(session.engine.collections.papers?.[arg]?.title ?? '')}`,
      component: props => (
        <Suspense fallback={loading}>
          <Notebook {...props} />
        </Suspense>
      ),
    },
  ],
};
