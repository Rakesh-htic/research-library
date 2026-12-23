# Architecture

> Version 1.0.0. Everything listed is built. See AI_RULES.md before changing anything.

## Big picture
```
UI (React views, Radix primitives, tokens.css)
  │  reads state (Zustand stores)      writes only via apply(ops, meta)
  ▼
Core
  ├─ Engine.apply / undo / redo / revert / purge  core/engine.ts (port of desktop library.js)  ✅
  ├─ DbSession: sync engine                    core/sync.ts     IndexedDB base + outbox → push/pull  ✅
  ├─ merge3                                    core/merge.ts                                       ✅
  ├─ migrations: MIGRATIONS[n]                 core/migrations.ts                                  ✅
  ├─ Library: registry + sessions              state/library.ts                                    ✅
  └─ module registry (hooks)                  modules/registry.ts                                 ✅
  │
  ▼
StorageAdapter (interface)
  ├─ DriveAdapter     storage/drive.ts   Google Drive REST v3 (fetch), drive.file scope   ✅
  ├─ MemoryAdapter    storage/memory.ts  in-memory (optionally in localStorage), tests + e2e ✅
  └─ LocalFolderAdapter (File System Access API)                               later
```

## Source layout
```
src/
  config.ts            public config (Client ID, scopes, version)                       ✅
  main.tsx, App.tsx    entry + app frame                                                ✅
  theme/               tokens.css, base.css, themes/*.css                               ✅
  core/                engine (apply/undo), sync, merge, migrations, schemas (Zod), ids, stats ✅
  storage/             StorageAdapter, DriveAdapter, MemoryAdapter, local.ts (Dexie)    ✅
  auth/                Google Identity Services token client; FakeAuth               ✅
  state/               app.ts (Zustand: sign-in, library), library.ts (registry)     ✅
  views/               Landing, Home, DatabaseShell, SyncChip, DbSettings            ✅
  ui/                  Radix wrappers (Dialog, Menu, Tip), shared CSS                ✅
  router.ts            hash routes                                                   ✅
  core/model.ts        read helpers: toPaper, paperRef/Link, tags, columns, valText    ✅
  modules/list/        List (select, 🗑 delete + Undo), FilterBar: query.ts (search syntax), searchIndex, filters, ops, tsv ✅
  modules/tags/        Tags ▾ panel (listButtons)                                    ✅
  modules/sample/      made-up sample papers                                         ✅
  modules/ai/          AIProvider interface stub (disabled)                          ✅
  rich/                markdown.ts (mdToHtml), math.ts (KaTeX → MathJax → raw), RichText, MdEditor (CodeMirror), format.ts, slash.ts ("/" menu), bubble.ts (selection bubble) ✅ — all write the same text syntax
  modules/editor/      slide-over editor, writing fields ('n' | colId | 't|colId|fid') ✅
  modules/columns/     Columns ▾ panel (listButtons), ops (columns, labels, values), ValueInput, TemplateCell, MiniText, ColumnsForm ✅
  modules/history/     History (Revert, backups) + Trash (Restore, Empty); history.ts = desktop acts/trash/restore/evText ✅
  modules/add_paper/   lookup.ts (parse, OpenAlex/Crossref/DataCite, sim, dupOf, candidateToPaper), panel, abstracts ✅
  modules/pdf/         inspect (pdfinfo port), match, naming, files (attach/rename/trash), ingest + log, cache (LRU), annotations, viewer/ ✅
  pwa/                 UpdatePrompt (new version → Reload), install prompt      ✅
  modules/conflicts/   conflict review view (keep / use other / keep both)        ✅
  io/                  types (bundle, Importer, Exporter), merge.ts (planMerge), formats/ (csv, bibtex, ris, paper), ImportWizard, ExportSection ✅
  importers/<id>/      research-library-1, icl-backup-1, rl-interchange-1, csv-1, bibtex-1, ris-1 ✅
  exporters/<id>/      rl-interchange, bibtex, ris, csv, markdown ✅
tests/unit/            Vitest
tests/fixtures/        synthetic data only
e2e/                   Playwright, against `vite preview`
```

## Key rules
- **One write path:** every change is `apply(ops, meta)`. Ops: `set` / `del` / `file`. Meta `by`: `user | undo | redo | restore | revert | import | ai`.
- **Local-first:** the UI reads and writes IndexedDB instantly. The sync engine pushes to Drive (debounced 2 s) and pulls (on open, on focus, every 60 s).
- **Drive is the source of truth.** On load, log lines after the snapshot's `eventCount` are replayed.
- **No direct Drive calls from UI.** Everything goes through `StorageAdapter`.
- **Modules extend through hooks.** The core changes only to add a hook.

## Sync in one picture
```
edit → Engine.apply → events → outbox (memory + IndexedDB) ──2 s / tab hide──▶ push:
          1. pull if the snapshot version changed (merge remote events)
          2. rewrite THIS device's current chunk(s) with the new lines   (log first)
          3. write database.json {eventCount, log.writers, stamps, collections} (snapshot second)
open / focus / 60 s ──▶ pull: per writer log, read lines after the counts we know (only changed chunk files)
          → apply newest-wins per document (stamps) on base
          → re-apply outbox → merge3 for docs changed on both sides → conflicts/{id}
```
- **Sharing (2.6):** a shared database is the owner's Drive folder, shared with Drive permissions (Editor = `writer`, Viewer = `reader`). Everyone appends to their own log (2.5), so no server is needed. Members need the full `drive` scope (asked on demand); the adapter then searches all drives. A Viewer's session is `viewOnly` (engine read-only, still pulls). Registry entries of shared databases carry `shared: { owner, drive? }`; *Remove from my list* never trashes the owner's folder. Module `sharing`: Settings → Sharing, Home → Shared with me (`homeSections` hook).
- Session states (`SyncChip`): saved · saving · offline · auth · error (backoff 2 s … 60 s) · missing (Recreate) · readonly.
- `Library.acquire/release` keep one session per database (React StrictMode safe).
- **Files:** a `file` event is a record. Uploads happen before their event; every other file event (`trash`, `move`, `rename`, also from undo / revert / restore) is carried out in Drive by `DbSession`'s file executor (`runFileOps`).

## Module hooks
A module exports one `ModuleDef` (`src/modules/types.ts`) and is listed in `src/modules/registry.ts`.

| Hook | Used by | Shape |
|---|---|---|
| `views` | sidebar + router | `{id, label, order, component, count?(c)}` |
| `settingsSections` | Database settings view (how the database works: sharing, PDFs, import / export) | `{id, order, component}` |
| `detailsSections` `label` (2.10) | the section's name in Layout → Paper panel (show / hide, order, templates) | `label?: string` |
| `layoutSections` | Layout view (2.9): how the database's pages look (list, filters, marks, note sections) | `{id, order, component}` |
| `homeSections` | Home page, under the databases (2.6) | `{id, order, component}` |
| `toolbarButtons` | top bar | `{id, order, render(ctx)}` |
| `listButtons` | row above the paper table (View ▾, Tags ▾, Columns ▾, Copy / Move to…) | `{id, order, render({session, dbId, selected, clearSelection})}` |
| `pages` | a full-window page at `#/db/<id>/<page>/<arg>` that replaces the shell (the PDF reader, the pen-notes notebook) | `{id, crumb? (2.12, top-bar label, default 'Reader'), title?({session, arg}), component({session, dbId, arg})}` |
| `noteTabs` | an extra tab in the reader's notes pane (Sketch) | `{id, label, order, render({session, pid})}` |
| `readerPanes` | the pane beside the PDF in the reader (notes with section tabs) | `{id, label, render({session, pid})}` |
| `listColumns` | a table column (key `m:<id>`: width, View ▾ hide, sort) | `{id, label, order, width, render(paper, {session}), sortValue?(paper, c)}` |
| `detailsSections` | a section of the Details panel | `{id, order, render({session, pid})}` |
| `listAside` | right of the list page (paper Details) | `{id, render({session, dbId})}` |
| `sideSections` | left sidebar under the views (Saved views, Tags); hidden when folded | `{id, order, render({session, dbId})}` |
| `listPanels` | top of the list page (sticky notes) | `{id, order, render({session, dbId})}` |
| `onOpen` | once per opened session, not read-only (list: Not required → tag; history: trash auto-clear after 30 days) | `(session) => void` |
| `rowBadges` | title cell of each row | `{id, render(paper, ctx)}` |
| `searchFields` | search index (`all` text) | `{id, text(paper, c)}` |
| `filters` | list filter (AND) | `{id, test(paper, c)}` |
| `filterGroups` | a filter group on the list page: pinned groups show on the page, the rest under **Filter ▾** (pins: Settings → List filters, app setting `pinnedFilters`) | `{id, label, order, pinned?, available?, active, clear, render(ctx), test?(paper, c, value)}`; own state in `ctx.value` / `ctx.setValue` |
| `collections` | docs | owned collection names |
| `commands` | Ctrl+K palette | `{id, label, run(ctx)}` |
| `editorPanels`, `aiTasks` | Phase 11 (AI bridge) | declared, not used yet |
| `views.hideWhenEmpty` | sidebar | hide the view while `count(c)` is 0 (Conflicts) |

Writes: modules build ops (e.g. `modules/list/ops.ts`) and call `session.engine.apply(ops, {label})`, never write storage directly.

`window.RLAPI` exposes the API in dev builds, for automation.

## Offline / PWA
- `vite-plugin-pwa` (`registerType: 'prompt'`): service worker precaches the app shell; `src/pwa/UpdatePrompt.tsx` shows *New version → Reload*; `src/pwa/install.ts` keeps the install prompt.
- Data never goes through the service worker: it lives in IndexedDB (working copy + outbox) and Drive.
- Offline start (`state/app.ts boot`): if Google can't be reached, open the cached registry and sessions with the last account; `online` → silent sign-in, flush, reload registry.
- `DriveAdapter` reports `offline` when `navigator.onLine` is false; the e2e fake Drive does the same.
- e2e runs with service workers blocked, except `e2e/phase9.spec.ts`.

## Quality gates (CI)
- Typecheck (strict), ESLint, Vitest (core / sync / search / rich text / columns / history / lookups / PDFs / import-export round trips).
- Playwright: every phase; `a11y.spec.ts` (axe, WCAG 2.1 AA, light + dark); `perf.spec.ts` (5000 papers); `phase9.spec.ts` (service worker, offline).

## Build & deploy
- Vite with `base: '/research-library/'`.
- `__APP_VERSION__` and `__BUILD_DATE__` are injected at build time.
- A strict CSP meta tag is injected **only in the build** (`vite.config.ts`).
- CI (`.github/workflows/ci.yml`) runs typecheck → lint → unit → build → e2e, then deploys `dist/` to GitHub Pages on `main`.

## Activity bus (`src/core/activity.ts`)
`activity.emit(pid, 'opened' | 'read' | 'edited')` — the editor (opened), the PDF viewer (read) and user edits (engine events) emit; the Recent module listens and writes `recent.json` (a side file, not in the history).

## Sign-in renewal
A Google token lasts 1 hour. `GoogleAuth.refresh()` renews only right after a click / key press (transient user activation): the Google window flashes once and the action goes on. Background sync never opens it: it pauses (*Sync paused · Resume*).

## Addresses and clicks
- `#/db/<id>/<view>` · `#/db/<id>/pdf/<paperId>` (reader, full window) · `#/db/<id>/paper/<paperId>` (list + editor). Back closes the reader / paper.
- Links are real `<a href>`: a plain click is handled in the app (`plainClick`), Ctrl / Cmd / Shift / middle-click are left to the browser (new tab / window).
- Tabs of the same browser tell each other after a save (`BroadcastChannel('rl-sync')`), and pull at once.

- **Top bar (2.9):** `views/AppBar.tsx` is on every signed-in screen: logo (→ Home), breadcrumb (database switcher › page), page tools, App settings (`#/settings`, app-wide: theme, version, sign out) and the account menu. Database pages put search, undo / redo, module toolbar buttons and sync in it.
