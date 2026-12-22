// Who is signed in, for personal marks (2.7). Kept apart from marks.ts so that stays pure (unit tests).
import { useApp } from '../../state/app';

export const me = (): string | null => useApp.getState().profile?.email || null;
