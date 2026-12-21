// Saved views: a named search + filters, kept in settings/db.views (synced). Shown in the sidebar.
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';
import type { ListFilters } from './filters';
import { setSettingOps } from './ops';

export type SavedView = { id: string; name: string; q: string; f: Partial<ListFilters> };

export function savedViews(c: Collections): SavedView[] {
  const v = (c.settings?.db as Record<string, unknown> | undefined)?.views;
  return Array.isArray(v) ? (v as SavedView[]).filter(x => x && typeof x.id === 'string' && typeof x.name === 'string') : [];
}
export function saveViewOps(c: Collections, name: string, q: string, f: ListFilters): { id: string; ops: Op[] } {
  const id = shortId('v');
  // the ext (module filter) state and empty parts are kept as they are; small enough to store
  return { id, ops: setSettingOps(c, { views: [...savedViews(c), { id, name: name.trim().slice(0, 60), q, f }] }) };
}
export function deleteViewOps(c: Collections, id: string): Op[] {
  return setSettingOps(c, { views: savedViews(c).filter(v => v.id !== id) });
}
