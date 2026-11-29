// My columns: managed in the floating "Columns ▾" panel above the paper table (create, edit, order, hide, delete).
import { Button, Popover } from '../../ui/ui';
import type { ModuleDef } from '../types';
import { ColumnsView } from './ColumnsView';

export const columnsModule: ModuleDef = {
  id: 'columns',
  collections: ['coldefs', 'colvals'],
  listButtons: [
    {
      id: 'columns',
      order: 20,
      render: ({ session, dbId }) => (
        <Popover wide label="My columns" trigger={<Button size="sm">Columns ({Object.keys(session.engine.collections.coldefs ?? {}).length}) ▾</Button>}>
          <ColumnsView session={session} dbId={dbId} />
        </Popover>
      ),
    },
  ],
};
