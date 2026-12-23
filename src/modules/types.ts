// The module contract. A feature lives in src/modules/<name>/ and exports one ModuleDef.
// The core reads these hooks; it changes only to ADD a hook (AI_RULES.md §3).
import type { LucideIcon } from '../ui/icons';
import type { ComponentType, ReactNode } from 'react';
import type { Collections } from '../core/schemas';
import type { Paper } from '../core/model';
import type { DbSession } from '../core/sync';
import type { Op } from '../core/engine';
import type { ListFilters } from './list/filters';
import type { Indexed } from './list/searchIndex';

export type ViewProps = { session: DbSession; dbId: string };

export type ViewDef = { id: string; label: string; icon?: LucideIcon | string; order: number; component: ComponentType<ViewProps>; count?: (c: Collections) => number; hideWhenEmpty?: boolean };
export type SearchFieldDef = { id: string; text: (p: Paper, c: Collections) => string };
export type RowBadgeDef = { id: string; render: (p: Paper, ctx: { session: DbSession; view: string }) => ReactNode };
/** A full-window page at #/db/<id>/<id>/<arg> (e.g. the PDF reader): replaces the shell. */
export type PageDef = { id: string; /** breadcrumb in the top bar (2.12); default 'Reader' */ crumb?: string; title?: (ctx: { session: DbSession; arg: string }) => string; component: ComponentType<{ session: DbSession; dbId: string; arg: string }> };
/** An extra tab in the reader's notes pane (after the note sections), e.g. Sketch pages. */
export type NoteTabDef = { id: string; label: string; order: number; render: (ctx: { session: DbSession; pid: string }) => ReactNode };
/** A pane beside the PDF in the reader (#/db/<id>/pdf/<paperId>), e.g. the notes with sections. */
export type ReaderPaneDef = { id: string; label: string; render: (ctx: { session: DbSession; pid: string }) => ReactNode };
/** A table column added by a module (key `m:<id>` for widths, hiding and sorting). */
export type ListColumnDef = { id: string; label: string; order: number; width: number; render: (p: Paper, ctx: { session: DbSession }) => ReactNode; sortValue?: (p: Paper, c: Collections) => number | string };
/** A section in the paper Details panel (under the buttons). */
export type DetailsSectionDef = { id: string; order: number; /** name in Layout → Paper panel (2.10) */ label?: string; render: (ctx: { session: DbSession; pid: string }) => ReactNode };
/** A panel on the right of the list page (paper Details). */
export type ListAsideDef = { id: string; render: (ctx: { session: DbSession; dbId: string }) => ReactNode };
/** A section in the left sidebar under the views (Saved views, Tags); hidden when the sidebar is folded. */
export type SideSectionDef = { id: string; order: number; render: (ctx: { session: DbSession; dbId: string }) => ReactNode };
/** A panel at the top of the list page (e.g. sticky notes). */
export type ListPanelDef = { id: string; order: number; render: (ctx: { session: DbSession; dbId: string }) => ReactNode };
/** A button above the paper table (e.g. Tags ▾, Columns ▾ panels). */
/** `selected` = ticked rows that are shown; `clearSelection` empties it. */
export type ListButtonDef = { id: string; order: number; render: (ctx: { session: DbSession; dbId: string; selected: string[]; clearSelection: () => void }) => ReactNode };
export type ToolbarButtonDef = { id: string; order: number; render: (ctx: { session: DbSession | null; dbId: string }) => ReactNode };
export type SettingsSectionDef = { id: string; order: number; component: ComponentType<ViewProps> };
export type HomeSectionDef = { id: string; order: number; component: ComponentType };
export type CommandDef = { id: string; label: string; run: (ctx: { session: DbSession | null; dbId: string }) => void };
export type FilterDef = { id: string; test: (p: Paper, c: Collections) => boolean };
/** Context a filter group renders with. `value` / `setValue` = this group's own state (module groups). */
export type FilterGroupCtx = {
  c: Collections;
  idx: Indexed[];
  f: ListFilters;
  setFilters: (patch: Partial<ListFilters>) => void;
  value: unknown;
  setValue: (v: unknown) => void;
  /** Write to the database (one undoable action), e.g. reorder tags by dragging chips. */
  apply: (ops: Op[], label: string) => void;
  readOnly: boolean;
};
/** One filter group on the list page: pinned groups show on the page, the rest in the Filter panel. */
export type FilterGroupDef = {
  id: string;
  label: string;
  order: number;
  /** Shown on the page by default (until the user picks in Settings). */
  pinned?: boolean;
  /** Hide the group when it has nothing to offer (e.g. no tags yet). */
  available?: (ctx: FilterGroupCtx) => boolean;
  /** Number of active filters in this group (0 = off). */
  active: (ctx: FilterGroupCtx) => number;
  clear: (ctx: FilterGroupCtx) => void;
  render: (ctx: FilterGroupCtx) => ReactNode;
  /** Module groups: filter rows using this group's own value. Built-in groups filter in filters.ts. */
  test?: (p: Paper, c: Collections, value: unknown) => boolean;
};

export type ModuleDef = {
  id: string;
  /** Collections this module owns (documentation + future checks). */
  collections?: string[];
  views?: ViewDef[];
  searchFields?: SearchFieldDef[];
  rowBadges?: RowBadgeDef[];
  toolbarButtons?: ToolbarButtonDef[];
  listButtons?: ListButtonDef[];
  listPanels?: ListPanelDef[];
  listAside?: ListAsideDef[];
  listColumns?: ListColumnDef[];
  readerPanes?: ReaderPaneDef[];
  noteTabs?: NoteTabDef[];
  detailsSections?: DetailsSectionDef[];
  sideSections?: SideSectionDef[];
  pages?: PageDef[];
  /** Project Settings tab: name, sharing, PDFs, import / export … (how the project works). */
  settingsSections?: SettingsSectionDef[];
  /** Project Layout tab (2.9): how this project's pages look (columns, filters, marks, note sections …). */
  layoutSections?: SettingsSectionDef[];
  /** Sections on the Home page under the database cards (2.6, e.g. Shared with me). */
  homeSections?: HomeSectionDef[];
  commands?: CommandDef[];
  filters?: FilterDef[];
  filterGroups?: FilterGroupDef[];
  /** Runs once each time a database session opens (e.g. tidy-ups like trash auto-clear). */
  onOpen?: (session: DbSession) => void;
  // later phases: editorPanels, importers, exporters, aiTasks
  editorPanels?: unknown[];
  importers?: unknown[];
  exporters?: unknown[];
  aiTasks?: unknown[];
};
