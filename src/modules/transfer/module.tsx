// Copy / Move selected papers to another database (buttons above the table while rows are ticked).
import { useState } from 'react';
import { Button } from '../../ui/ui';
import type { ListButtonDef, ModuleDef } from '../types';
import { TransferDialog } from './TransferDialog';
import './transfer.css';

function TransferButtons({ ctx }: { ctx: Parameters<ListButtonDef['render']>[0] }) {
  const [mode, setMode] = useState<'copy' | 'move' | null>(null);
  // keep the dialog's list fixed while it is open (the selection clears when done)
  const [pids, setPids] = useState<string[]>([]);
  if (!ctx.selected.length && !mode) return null;
  const open = (m: 'copy' | 'move') => (setPids(ctx.selected), setMode(m));
  return (
    <>
      {ctx.selected.length > 0 && (
        <>
          <Button size="sm" onClick={() => open('copy')}>
            Copy to… ({ctx.selected.length})
          </Button>
          {!ctx.session.engine.readOnly && (
            <Button size="sm" onClick={() => open('move')}>
              Move to… ({ctx.selected.length})
            </Button>
          )}
        </>
      )}
      {mode && <TransferDialog open mode={mode} onOpenChange={o => !o && setMode(null)} session={ctx.session} dbId={ctx.dbId} pids={pids} onDone={ctx.clearSelection} />}
    </>
  );
}

export const transferModule: ModuleDef = {
  id: 'transfer',
  listButtons: [{ id: 'transfer', order: 30, render: ctx => <TransferButtons ctx={ctx} /> }],
};
