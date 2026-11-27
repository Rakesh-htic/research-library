# Architecture

> Skeleton (Phase 0). Each phase fills in its section. ✅ = built, ⏳ = planned.

## Big picture
```
UI (React views, Radix primitives, tokens.css)
  │  reads state (Zustand stores)      writes only via apply(ops, meta)
  ▼
Core
  ├─ apply / undo / redo / revert / trash      (port of desktop library.js)   ⏳ P1/P5
  ├─ sync engine: IndexedDB working copy + outbox → push/pull                 ⏳ P1
  ├─ migrations: MIGRATIONS[n]                                                ⏳ P1
  └─ module registry (hooks)                                                  ⏳ P2
  │
  ▼
StorageAdapter (interface)
  ├─ DriveAdapter     Google Drive REST v3 (fetch), drive.file scope           ⏳ P1
  ├─ MemoryAdapter    in-memory, for unit + e2e tests                          ⏳ P1
  └─ LocalFolderAdapter (File System Access API)                               later
```

## Source layout
```
src/
  config.ts            public config (Client ID, scopes, version)                       ✅
  main.tsx, App.tsx    entry + router (hash routes: #/db/<id>/list)                     ✅ (hello)
  theme/               tokens.css, base.css, themes/*.css                               ✅
  core/                apply, history, sync, migrations, schemas (Zod), registry        ⏳
  storage/             StorageAdapter, DriveAdapter, MemoryAdapter, IndexedDB (Dexie)   ⏳
  auth/                Google Identity Services token client; fake auth for tests       ⏳
  modules/<name>/      features: list, editor, columns, history, add_paper, pdf, ai…    ⏳
  importers/<id>/      one folder per import format                                     ⏳
  exporters/<id>/      one folder per export format                                     ⏳
tests/unit/            Vitest
tests/fixtures/        synthetic data only
e2e/                   Playwright, against `vite preview`
```

## Key rules
- **One write path:** every change is `apply(ops, meta)`. Ops: `set` / `del` / `file`. Meta `by`: `user | undo | redo | restore | revert | import | ai`.
- **Local-first:** the UI reads and writes IndexedDB instantly. The sync engine pushes to Drive (debounced 2 s) and pulls (on open, on focus, every 60 s).
- **Drive is the source of truth.** On load, any events newer than the snapshot's `lastEventId` are replayed.
- **No direct Drive calls from UI.** Everything goes through `StorageAdapter`.
- **Modules extend through hooks.** The core changes only to add a hook.

## Module hooks (⏳ Phase 2)
`collections`, `routes/views`, `toolbarButtons`, `rowBadges`, `filters`, `searchFields`, `editorPanels`, `settingsSections`, `importers`, `exporters`, `commands`, `aiTasks`.

`window.RLAPI` exposes the API in dev builds, for automation.

## Build & deploy
- Vite with `base: '/research-library/'`.
- `__APP_VERSION__` and `__BUILD_DATE__` are injected at build time.
- A strict CSP meta tag is injected **only in the build** (`vite.config.ts`).
- CI (`.github/workflows/ci.yml`) runs typecheck → lint → unit → build → e2e, then deploys `dist/` to GitHub Pages on `main`.
