// The module contract. A feature lives in src/modules/<name>/ and exports one ModuleDef.
// The core reads these hooks; it changes only to ADD a hook (AI_RULES.md §3).
import type { ComponentType, ReactNode } from 'react';
import type { Collections } from '../core/schemas';
import type { Paper } from '../core/model';
import type { DbSession } from '../core/sync';

export type ViewProps = { session: DbSession; dbId: string };

export type ViewDef = { id: string; label: string; order: number; component: ComponentType<ViewProps>; count?: (c: Collections) => number; hideWhenEmpty?: boolean };
export type SearchFieldDef = { id: string; text: (p: Paper, c: Collections) => string };
export type RowBadgeDef = { id: string; render: (p: Paper, ctx: { session: DbSession; view: string }) => ReactNode };
export type ToolbarButtonDef = { id: string; order: number; render: (ctx: { session: DbSession | null; dbId: string }) => ReactNode };
export type SettingsSectionDef = { id: string; order: number; component: ComponentType<ViewProps> };
export type CommandDef = { id: string; label: string; run: (ctx: { session: DbSession | null; dbId: string }) => void };
export type FilterDef = { id: string; test: (p: Paper, c: Collections) => boolean };

export type ModuleDef = {
  id: string;
  /** Collections this module owns (documentation + future checks). */
  collections?: string[];
  views?: ViewDef[];
  searchFields?: SearchFieldDef[];
  rowBadges?: RowBadgeDef[];
  toolbarButtons?: ToolbarButtonDef[];
  settingsSections?: SettingsSectionDef[];
  commands?: CommandDef[];
  filters?: FilterDef[];
  // later phases: editorPanels, importers, exporters, aiTasks
  editorPanels?: unknown[];
  importers?: unknown[];
  exporters?: unknown[];
  aiTasks?: unknown[];
};
