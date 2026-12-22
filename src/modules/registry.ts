// The list of modules. Add a module = add one import + one entry here.
import type { HomeSectionDef, NoteTabDef, ReaderPaneDef, DetailsSectionDef, ListAsideDef, ListButtonDef, ListColumnDef, ListPanelDef, ModuleDef, PageDef, SideSectionDef, SettingsSectionDef, ToolbarButtonDef, ViewDef } from './types';
import { listModule } from './list/module';
import { tagsModule } from './tags/module';
import { aiModule } from './ai/module';
import { columnsModule } from './columns/module';
import { historyModule } from './history/module';
import { addPaperModule } from './add_paper/module';
import { pdfModule } from './pdf/module';
import { ioModule } from './io/module';
import { conflictsModule } from './conflicts/module';
import { transferModule } from './transfer/module';
import { recentModule } from './recent/module';
import { stickiesModule } from './stickies/module';
import { detailsModule } from './details/module';
import { marksModule } from './marks/module';
import { notesModule } from './notes/module';
import { inkModule } from './ink/module';
import { mediaModule } from './media/module';
import { sharingModule } from './sharing/module';

const MODULES: ModuleDef[] = [listModule, tagsModule, columnsModule, historyModule, addPaperModule, pdfModule, ioModule, conflictsModule, transferModule, recentModule, stickiesModule, detailsModule, marksModule, notesModule, inkModule, mediaModule, sharingModule, aiModule];

export const allModules = (): ModuleDef[] => MODULES;
export const moduleViews = (): ViewDef[] => MODULES.flatMap(m => m.views ?? []).sort((a, b) => a.order - b.order);
export const moduleSettings = (): SettingsSectionDef[] => MODULES.flatMap(m => m.settingsSections ?? []).sort((a, b) => a.order - b.order);
export const moduleLayout = (): SettingsSectionDef[] => MODULES.flatMap(m => m.layoutSections ?? []).sort((a, b) => a.order - b.order);
export const moduleListButtons = (): ListButtonDef[] => MODULES.flatMap(m => m.listButtons ?? []).sort((a, b) => a.order - b.order);
export const moduleListPanels = (): ListPanelDef[] => MODULES.flatMap(m => m.listPanels ?? []).sort((a, b) => a.order - b.order);
export const moduleListAside = (): ListAsideDef[] => MODULES.flatMap(m => m.listAside ?? []);
export const moduleSideSections = (): SideSectionDef[] => MODULES.flatMap(m => m.sideSections ?? []).sort((a, b) => a.order - b.order);
export const moduleListColumns = (): ListColumnDef[] => MODULES.flatMap(m => m.listColumns ?? []).sort((a, b) => a.order - b.order);
export const moduleDetailsSections = (): DetailsSectionDef[] => MODULES.flatMap(m => m.detailsSections ?? []).sort((a, b) => a.order - b.order);
export const moduleReaderPanes = (): ReaderPaneDef[] => MODULES.flatMap(m => m.readerPanes ?? []);
export const moduleHomeSections = (): HomeSectionDef[] => MODULES.flatMap(m => m.homeSections ?? []).sort((a, b) => a.order - b.order);
export const moduleNoteTabs = (): NoteTabDef[] => MODULES.flatMap(m => m.noteTabs ?? []).sort((a, b) => a.order - b.order);
export const modulePages = (): PageDef[] => MODULES.flatMap(m => m.pages ?? []);
export const moduleOnOpen = () => MODULES.flatMap(m => (m.onOpen ? [m.onOpen] : []));
export const moduleToolbar = (): ToolbarButtonDef[] => MODULES.flatMap(m => m.toolbarButtons ?? []).sort((a, b) => a.order - b.order);
