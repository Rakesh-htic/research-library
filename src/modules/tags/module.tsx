// My tags: managed in the floating "Tags ▾" panel above the paper table (create, rename, colour, delete).
import { Button, Popover } from '../../ui/ui';
import type { ModuleDef } from '../types';
import { TagsView } from './TagsView';
import { SideTags } from './SideTags';

export const tagsModule: ModuleDef = {
  id: 'tags',
  collections: ['tagdefs', 'papertags', 'autotagdefs'],
  sideSections: [{ id: 'tags', order: 20, render: ({ session, dbId }) => <SideTags session={session} dbId={dbId} /> }],
  listButtons: [
    {
      id: 'tags',
      order: 10,
      render: ({ session, dbId }) => (
        <Popover wide label="My tags" trigger={<Button size="sm">Tags ({Object.keys(session.engine.collections.tagdefs ?? {}).length}) ▾</Button>}>
          <TagsView session={session} dbId={dbId} />
        </Popover>
      ),
    },
  ],
};
