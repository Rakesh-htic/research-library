# Research Library (web)

Research-paper databases in your browser. Sign in with Google; all data and PDFs are saved in **your own Google Drive**.

**App:** <https://rakesh-htic.github.io/research-library/>

> Status: **Phase 9**: sign-in, Drive sync, databases, paper list (search, filters, tags), notes editor with Markdown + LaTeX, My columns + templates, History / Trash / backups, Add paper with lookups + abstracts, PDFs (match, upload, viewer, highlights), import / export, installable offline app. See [CHANGELOG](CHANGELOG.md).

## Use
1. Open the app → **Sign in with Google**.
2. The app creates a **Research Library** folder in My Drive.
3. Create a database, or **Import** one: an old desktop library, a backup, BibTeX, RIS or CSV.
4. Per paper you can:
   - tick it *Not required*
   - tag it
   - write notes (Markdown + LaTeX)
   - fill your own columns and templates
   - attach and highlight PDFs

It works offline as an installable app (Chrome: ⋮ → *Install Research Library*, or **Install app** in the account menu) and syncs when you are back online. A new version shows **New version available → Reload**.

The app only uses the `drive.file` permission, so it sees **only the files it created**, nothing else in your Drive.

## Develop
Needs Node 22 (`nvm use`).

```bash
npm install
npm run dev          # http://localhost:5173/research-library/
npm run check        # typecheck → lint → unit → build → e2e
```

| Script | What |
|---|---|
| `npm run dev` | dev server |
| `npm run build` | production build into `dist/` |
| `npm test` | unit tests (Vitest) |
| `npm run e2e` | end-to-end tests (Playwright, against a build with fake sign-in + in-memory Drive) |
| `npm run dev:fake` | dev server with fake sign-in + in-memory Drive (no Google needed) |
| `npm run lint` / `typecheck` | ESLint / `tsc` |

Every push to `main` runs CI and deploys to GitHub Pages (`.github/workflows/ci.yml`).

## Docs
- [AI_RULES.md](AI_RULES.md): rules for every change (read first)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md)
- [docs/GOOGLE_SETUP.md](docs/GOOGLE_SETUP.md)
- [docs/THEMING.md](docs/THEMING.md)
- [docs/IMPORT_EXPORT.md](docs/IMPORT_EXPORT.md)

## Privacy
This repo is public and holds **code only**. Your papers, notes and PDFs live in your Drive and your browser, never here.
