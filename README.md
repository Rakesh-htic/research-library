# Research Library (web)

Research-paper databases in your browser. Sign in with Google; all data and PDFs are saved in **your own Google Drive**. Works offline as an installable app.

**App:** <https://rakesh-htic.github.io/research-library/> · **Version 1.0.0** · [CHANGELOG](CHANGELOG.md)

## Use
1. **Sign in with Google.** On the consent screen, tick *Google Drive* (the app sees **only the files it creates**).
2. **Home:** your databases. Use **+ New database** (empty, tags + columns from another, or a full copy), or **Import** (desktop library folder, backup, CSV / BibTeX / RIS).
3. **In a database:**
   - **List:** search (advanced syntax: press **?** next to the search box), filters (**Filter ▾**, pin what you use), sort, tags, select rows, 🗑 delete (Undo; Trash keeps it 30 days).
   - **Notes:** Markdown + LaTeX + `{red|colour}` / `==highlight==` / `++underline++`. Click a cell or **+ Write**.
   - **Tags ▾ / Columns ▾** above the table: manage tags; columns of any type, including templates (forms). One-click suggestions.
   - **+ Add paper** by DOI, arXiv ID or link, OpenAlex id, or title. Abstracts are fetched too.
   - **PDFs:** drop them anywhere, use **+ PDFs**, or **+ PDF** on a row. They are matched, uploaded to Drive, and open in the viewer with highlights.
   - **Tick rows** → *Copy to…* / *Move to…* another database (new or existing; duplicates: Replace or Keep old).
   - **Tags:** drag the chips (filter bar) or ⠿ in *Tags ▾* to arrange them. A tag removed from its last paper disappears.
   - **ⓘ** in the top bar shows the database's numbers.
   - **Click a title** → the Details panel (everything about the paper; ↑ ↓ to move). **Marks**: status, ★ relevance, flags (keys 1–5 · S · F).
   - **Images & videos** in a paper's Details: pictures and clips (≤ 200 MB) in Drive, or YouTube / Vimeo links; play them here. Drop or paste pictures.
   - **Sharing**: share a database with your group (Editor / Viewer), Shared with me, Shared Drives; History shows who changed what.
   - **PDF tools**: highlight / underline / strike-through, comments pinned on the page, capture a figure into Images & videos, the paper's outline, clickable links and citations, dark pages, go to page, Ctrl+scroll zoom.
   - **Handwriting**: pen, highlighter pen and eraser on PDF pages, and sketch pages beside the notes (Apple Pencil / Wacom pressure).
   - **Reader**: PDF + notes side by side, notes in sections (Summary, Method, …); a highlight → *Notes* adds the quote with its page.
   - **View ▾**: choose the columns shown. **Recent**: papers you opened, read or edited. **📌 Notes**: sticky notes for the database.
   - **◧ / Ctrl+B** folds the left sidebar to icons. Drag a column header's edge to resize it (double-click resets).
   - **PDF ▾** on a row: *Replace PDF…* / *Remove PDF*. Attaching to a paper warns when the PDF looks like a different paper.
   - **History** (Revert anything), **Trash** (Restore), **Layout** (columns, filters, marks, note sections), **Settings** (sharing, PDF names, export…); theme and version in **App settings** (gear, top right).
4. **Offline:** install it (Chrome ⋮ → *Install*, or **Install app**). It opens without internet and syncs when back.

### Keyboard
| Keys | Does |
|---|---|
| **Ctrl+K** | command palette: views, databases, open a paper by title, add paper / PDFs, theme… |
| **/** | search |
| **Ctrl+Z** / **Ctrl+Shift+Z** | undo / redo (outside text boxes; inside a text box they undo typing) |
| **Ctrl+B / I / U / K** | bold, italic, underline, link (in notes) |
| **Ctrl+Shift+H** | highlight |
| **Ctrl+M** / **Ctrl+Shift+M** | `$x$` / `$$ … $$` |
| **Ctrl+Enter** | Find (Add paper) |
| **Tab** first | *Skip to content* |

### Where things are in Drive
`My Drive/Research Library/<database>/` contains:
- `database.json`: all data
- `history/`: every change
- `pdfs/` and `trash/`
- `backups/`: one per day, newest 30

`_app/registry.json` lists your databases. See [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md).

## Develop
Needs Node 22 (`nvm use`).
```bash
npm install
npm run dev          # http://localhost:5173/research-library/  (real Google sign-in)
npm run dev:fake     # fake sign-in + in-memory Drive, no Google needed
npm run check        # typecheck → lint → unit → build → e2e  (run before every commit)
```
| Script | What |
|---|---|
| `npm test` | unit tests (Vitest): core, sync, search, rich text, columns, history, lookups, PDFs, import/export round trips |
| `npm run e2e` | Playwright against a build with fake sign-in + in-memory Drive: every phase, accessibility (axe, light + dark), 5000-paper performance, offline PWA |
| `npm run build` | production build into `dist/` |

Local-only checks on your real data (never committed):
```bash
RL_REAL_LIBRARY=/path/library.json npx vitest run tests/unit/real-library.test.ts
```
```bash
RL_REAL_FOLDER=/path/interaction-window npx vitest run tests/unit/real-import.test.ts
```

Every push to `main` runs CI and deploys to GitHub Pages.

## Docs
- [AI_RULES.md](AI_RULES.md): rules for every change (**read first**)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): modules, sync, offline
- [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md): every collection, Drive layout, versions
- [docs/IMPORT_EXPORT.md](docs/IMPORT_EXPORT.md): how to add a format
- [docs/THEMING.md](docs/THEMING.md): how to restyle ("make it look like X")
- [docs/GOOGLE_SETUP.md](docs/GOOGLE_SETUP.md): the one-time Google Cloud setup

## Privacy
This repo is public and holds **code only**. Your papers, notes and PDFs live in your Drive and your browser. The access token is kept in memory only.
