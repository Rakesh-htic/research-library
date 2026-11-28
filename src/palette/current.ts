import { create } from 'zustand';
import type { DbSession } from '../core/sync';

/** The open database (set by DatabaseShell) so app-wide tools (palette) can act on it. */
export const useCurrent = create<{ session: DbSession | null; dbId: string }>(() => ({ session: null, dbId: '' }));
