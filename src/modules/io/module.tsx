import type { ModuleDef } from '../types';
import { ImportExportSection } from '../../io/ExportSection';
import { IMPORTERS } from '../../importers';
import { EXPORTERS } from '../../exporters';

export const ioModule: ModuleDef = {
  id: 'io',
  settingsSections: [{ id: 'import-export', order: 40, component: ImportExportSection }],
  importers: IMPORTERS,
  exporters: EXPORTERS,
};
