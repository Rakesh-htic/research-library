import type { ModuleDef } from '../types';
import { Tip, Button } from '../../ui/ui';
import { AI_ENABLED } from './provider';

/** AI stub: a disabled "AI" button until Phase 11 (Claude copy-paste bridge). */
export const aiModule: ModuleDef = {
  id: 'ai',
  toolbarButtons: [
    {
      id: 'ai',
      order: 90,
      render: () => (
        <Tip text="AI (Claude copy-paste bridge) arrives in Phase 11">
          <span>
            <Button size="sm" variant="ghost" disabled={!AI_ENABLED}>
              ✦ AI
            </Button>
          </span>
        </Tip>
      ),
    },
  ],
  aiTasks: [],
};
