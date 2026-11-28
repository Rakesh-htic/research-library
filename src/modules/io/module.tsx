import { Suspense, lazy } from 'react';
import type { ModuleDef, ViewProps } from '../types';

// import / export code (parsers, zip) loads only when Settings is opened
const Section = lazy(() => import('../../io/ExportSection').then(m => ({ default: m.ImportExportSection })));
const LazySection = (p: ViewProps) => (
  <Suspense fallback={null}>
    <Section {...p} />
  </Suspense>
);

export const ioModule: ModuleDef = {
  id: 'io',
  settingsSections: [{ id: 'import-export', order: 40, component: LazySection }],
};
