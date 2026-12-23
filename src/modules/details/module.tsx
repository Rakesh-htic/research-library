// Paper Details: the right-hand panel of the list (Atelier, 2.0).
import type { ModuleDef } from '../types';
import { DetailsPanel } from './DetailsPanel';
import { useDetails } from './store';
import { PanelLayout } from './PanelLayout';

function Aside({ session }: { session: Parameters<typeof DetailsPanel>[0]['session'] }) {
  const pid = useDetails(s => s.pid);
  return pid ? <DetailsPanel session={session} pid={pid} /> : null;
}

export const detailsModule: ModuleDef = {
  id: 'details',
  listAside: [{ id: 'details', render: ({ session }) => <Aside session={session} /> }],
  layoutSections: [{ id: 'panel', order: 14, component: PanelLayout }],
};
