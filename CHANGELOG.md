# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com/); versions: [SemVer](https://semver.org/).

## [Unreleased]
Planned ideas live in [docs/TODO.md](docs/TODO.md).

## [2.13.1] - 2026-12-24
### Fixed (iPad feedback: handwriting lagged, looked jagged, lines too thick)
- Writing no longer redraws the whole page for every Pencil point: the new stroke is drawn on its own, once per screen frame, and finished strokes are drawn once and remembered. On a slowed-down test browser (6×) the old version fell behind the pen; the new one keeps up.
- Smoother handwriting: a smooth curve through the Pencil's points instead of straight joins, less smoothing lag so letters keep their shape, and lightly smoothed pressure (sensor noise made bumpy edges). Where the browser offers it, the tip is drawn slightly ahead of the pen.
- Line width: finer default pens (about 0.5 mm, was about 1.4 mm), a gentler pressure response, and Fine / Medium / Bold presets beside the size slider (sizes shown in mm). Your colours and choices are kept; pen sizes saved before this version move to the new defaults.
- Shapes: hold a little longer (0.6 s) to snap; loops smaller than about 1 cm (letters like o, a, e) are never turned into circles; a "Snap shapes" button turns it off.
- iPad: long-pressing on a page no longer starts text selection or the magnifier.

## [2.13.0] - 2026-12-23
### Added
- Pen notes: hold the pen still at the end of a stroke and a rough shape becomes a clean one: line, bent line, circle, ellipse, rectangle, triangle, other polygons. Handwriting is left as written.
- Lasso: circle ink, text and images to move (drag), resize (corner handle), recolour, copy, cut, duplicate or delete. Keys: Del, Ctrl+C / X / D / V, Esc. Paste on another page from its ⋯ menu ("Paste here"). The lasso also works on PDF pages.
- Text boxes on pages: Text tool, tap and type; tap a box to edit it; empty removes it.
- Images on pages: the Image button (on the iPad: Photos, camera or Files) or paste a picture (Ctrl+V). Stored in the database's media/ folder, shown on the page only.
- New collection `inkitems` (text boxes and images). Older app versions keep it but don't show it.
### Fixed
- Importing a paper's pen notes into another database kept the page count but lost the page shape and paper.
- History now names the paper for pen-note changes.

## [2.12.0] - 2026-12-23
### Added
- Pen notes, full window (#/db/<id>/notebook/<paper>): big A4 pages you scroll, a floating pen bar, a page list, zoom (pinch, Ctrl+wheel, buttons). Open it from the paper panel ("Pen notes") or the reader's Pen notes tab ("Full screen").
- Paper per page: dots, lines (with a margin), 5 mm grid or blank. Page menu: paper, insert a page after, move up / down, delete (Undo brings it back).
- Pens: fountain pen (thicker with pressure), ballpoint (even line), pencil (soft grey), highlighter. Each keeps its own size; colours and sizes are remembered on this device.
- Eraser: whole strokes, or only the part you rub over.
- Hold the pen still at the end of a stroke → it becomes a straight line.
- iPad: once the Apple Pencil is used, fingers only scroll and zoom ("Pencil only"; a switch in the pen bar lets fingers draw). Two-finger tap = undo, three-finger tap = redo, pinch = zoom. The Pencil no longer scrolls the page.
- The same pens and eraser work on PDF pages.
### Changed
- The reader's "Sketch" tab is now "Pen notes". Pages made before 2.12 keep their shape and dotted paper.
- The eraser also catches fast strokes (it checks the line between points, not just the points).
- Full-window pages fit the iPad's visible height.

## [2.11.0] - 2026-12-23
### Added
- Note editor: type / at the start of a word for a menu of headings, lists, to-dos, equations, tables, code, links, colours and today's date. Esc closes the menu only.
- Select text → a small bar to make it bold, italic, underlined, struck, coloured, highlighted, a link, inline math or code. On touch screens it sits below the selection.
- Write only / Write and preview / Preview only views (Write only is a calm, centred page). The formatting bar is slimmer (less-used items under ⋯) and can be hidden. Both choices are remembered on this device.
- The reader's notes get the same / menu and selection bar.
### Changed
- Faster start: the notes editor now loads when first needed (first download 542 → 369 KB).
### Unchanged
- The note text format: everything still writes the same Markdown, LaTeX, {colour|…} and ==highlight== syntax.

## [2.10.0] - 2026-12-23
### Added
- PDF reader: drag the divider between PDF and notes (double-click resets; ← → keys), swap sides. Remembered on this device.
- Paper panel: drag its left edge to resize; full screen (Esc returns) with the PDF beside it (drag to resize).
- Layout → Paper panel: show / hide and reorder sections; templates (e.g. "Reading", "Review"), one for all papers or chosen per paper in the panel. Stored in `settings/db.details`.
### Fixed
- On narrow windows the paper panel could cover the top bar in newer browsers.

## [2.9.0] - 2026-12-22
### Added
- New logo (open book + spark): app icon, browser tab and the top-left of every screen; click it to go Home.
- One top bar everywhere (also in the PDF reader): logo › database (switch here) › page, search, undo / redo, sync, App settings, account.
- **Layout** tab per database: list, filters, marks and note sections (moved from Settings). New module hook `layoutSections`.
- **App settings** page (gear in the top bar or account menu): theme and colours, version, install, sign out.
### Changed
- Database Settings keeps how the database works: name / colour / icon, sharing, lookups, PDFs, import / export, sync, delete.

## [2.8.0] - 2026-12-22
### Added
- Quality gates in `npm run check` and CI: privacy/secret scan, stricter lint (type-aware), unit-test coverage floor, app size budget, security audit of shipped libraries.
### Security
- Updated DOMPurify 3.5.2, KaTeX 0.16.47, fflate 0.8.4 and zod 4.6.7 (known advisories); developer tools updated within their major versions.

## [2.7.0] - 2026-12-22
### Added
- Personal marks: in Settings → Marks, “Each person keeps their own marks”. Status, stars and flags are then per person; Details shows what the others marked. Off by default; existing marks stay as everyone's starting point.

## [2.6.1] - 2026-12-22
### Added
- A privacy page (`privacy.html`), needed for Google's consent screen.

## [2.6.0] - 2026-12-22
### Added
- **Share a database with your group:** Settings → **Sharing** → *Allow and share…* → invite by email as **Editor** or **Viewer**; change or remove roles. Google emails the person.
- **Shared with me** on Home: databases others shared with you → *Add to my databases*.
- **Viewers** can read and stay in sync but not change anything ("View only" banner).
- **Shared Drives:** *New database* → *Where* → a Shared Drive.
- Shared databases show a 👥 badge; their menu says *Remove from my list* (the owner's data stays).
### Notes
- Sharing needs the full Google Drive permission, asked only when you use sharing. Add colleagues as test users and add the `drive` scope in Google Cloud: see `docs/GOOGLE_SETUP.md` §7.

## [2.5.0] - 2026-12-22
### Changed
- **Safe for many writers** (groundwork for sharing): each device now saves its changes to its own history file, so two people or two computers saving at the same moment can no longer overwrite each other. Every device ends with the same data: the newest edit wins per item (text clashes are kept for review as before).
- A device's clock never goes back: an edit you make after seeing someone else's is always counted as newer.
- History shows **who** made a change when it wasn't you.
### Format
- Database snapshot version 2 (`log.writers`, `stamps`). Older databases are upgraded on first save; their old history file stays readable. An app older than 2.5 opens upgraded databases read-only (reload to update).

## [2.4.0] - 2026-12-22
### Added
- **Underline and strike-through**: the pop-up after selecting text now has *Highlight · Underline · Strike through*, then the colour.
- **Comments on the page**: the speech-bubble tool, then click where it belongs; a pin appears there and the comment opens in the side panel.
- **Capture a figure**: the crop tool, then drag a box around a figure or equation; it is saved as a picture in the paper's *Images & videos* ("Figure p3.png").
- **Outline**: the side panel has *Highlights · Outline*; click a section to jump.
- **Links work**: web links open in a new tab; links inside the paper (citations, figures, sections) jump to their page.
- **Dark pages** (moon button, per device), a **page number box** (type a page, Enter), and **Ctrl + mouse wheel / pinch** to zoom.
### Fixed
- The page number showed the second-to-last page when the last page was in view.

## [2.3.0] - 2026-12-22
### Added
- **Your own colours everywhere**: tags, status steps and flags, sticky notes, the database colour, PDF highlights, pen ink and note text / note highlights now have the suggested swatches **plus** a colour wheel (any colour, with its hex code). Custom colours are blended with the theme so text stays readable in light and dark.
- Notes: `{#ff8800|text}` and `{hl-#ffee00|text}` (the editor's colour menus insert them).
### Changed
- A colour wheel applies once, when you finish choosing (no repeated changes while dragging).

## [2.2.0] - 2026-12-22
### Added
- **Images & videos** for every paper (Details panel): *+ Image / video* (pictures up to 25 MB, videos up to 200 MB, stored in the database's `media/` folder in your Drive), *+ Link* (YouTube or Vimeo), or paste a picture. Dropping pictures / videos on the window adds them to the paper open in Details.
- A viewer: pictures full size, videos play here, YouTube (privacy-enhanced, no cookies) / Vimeo embedded; captions; ← → between items; delete (to Trash; Undo / Restore bring it back).
- Media travel with their paper (Trash, copy / move, import) and are cached for offline viewing like PDFs.
### Changed
- Content-Security-Policy allows the YouTube (no-cookie) and Vimeo players, YouTube thumbnails, and playing local video blobs.

## [2.1.0] - 2026-12-22
### Added
- **Handwriting on PDFs**: in the reader's toolbar, **Pen**, **Highlighter pen** and **Eraser** (click again to stop), 6 ink and 5 highlighter colours, size. Strokes follow the page at any zoom.
- **Sketch pages**: the notes pane has a **Sketch** tab with dotted pages to write or draw on; *+ Page*, delete a page.
- Pen pressure (Apple Pencil on iPad, Wacom); once a pen is used, finger touches are ignored (palm rejection). Mouse works too.
- Every stroke is one undoable change, synced, and travels with its paper (Trash, export, copy / move, import).
- Module hook `noteTabs`.

## [2.0.0] - 2026-12-22
**2.0: the Atelier redesign is complete** (steps: 1.7 look · 1.8 layout · 1.9 marks · 2.0 reading screen).
### Added
- **Reading screen**: the PDF and your notes side by side, with a header (← All papers, the title) and three layouts: *PDF* · *PDF + notes* · *Notes* (remembered on this device). **Esc** goes back to the list.
- **Note sections**: tabs Summary · Problem · Method · Results · Limitations · My ideas · Quotes, plus *Other* (text before the first heading) and *All* (the whole note). A section reads like a page; click to write (Markdown + LaTeX); saves as you type. A dot marks sections that have text.
- **Highlight → notes**: each highlight's *Notes* button adds `> quote (p. N)` to the Quotes section.
- Settings → **Note sections**: your own section list per database.
- Module hook `readerPanes`.
### Notes
- No data format change: sections are `## Heading` parts of the same note, so old notes, search, the list and exports are unchanged.

## [1.9.0] - 2026-12-21
2.0, step 3 of 4: paper marks.
### Added
- **Reading status** (To read → Reading → Read → Cited), **★ relevance 1–5** and **flags** (Important, Must cite, Revisit) for every paper. Synced, undoable.
- In the list: *Status* and *Relevance* columns (click the pill / a star; sortable; hide them in View ▾); flags show under the title.
- In the Details panel: a Marks section. Keys while it is open: **1–5** stars, **0** clear, **S** next status, **F** first flag.
- Filter ▾ → *Status*, *Relevance* (★★★★ or more…), *Flags*.
- Settings → **Marks**: rename, recolour, add or remove status steps and flags per database.
- Marks travel with their paper: Trash / Restore, export, copy / move, import.
- Module hooks `listColumns`, `detailsSections`.
### Fixed
- *Clear filters* could leave one of several module filters (Recently used, Status, …) switched on.

## [1.8.0] - 2026-12-21
2.0, step 2 of 4: the Atelier layout.
### Added
- **Details panel** on the right of the list: click a paper title to see everything about it (authors, venue, DOI ↗, Read PDF / Attach PDF, tags, my columns, notes, highlights that open the PDF at that page, abstract, added / opened / read). **↑ ↓** move to the previous / next paper, **Esc** closes. Ctrl+click a title: the paper in a new tab.
- **Page header**: the view's name ("All papers" or a saved view) and counts.
- **Saved views**: *Save view* names the current search + filters; they appear in the sidebar (click to apply, ✕ to delete, undoable). Synced.
- **Sidebar tags** with counts (in your order): click to show that tag's papers.
### Changed
- *List* is now called **All papers**. A paper's address (`…/paper/<id>`) opens its Details panel.

## [1.7.0] - 2026-12-21
2.0, step 1 of 4: the **Atelier** look.
### Changed
- New default look **Atelier**: warm paper ground, ink-blue accent, *Newsreader* serif for headings and paper titles, *Inter* for the interface. A matching warm dark mode. The 1.x look is still there: Settings → Look → *Calm blue (1.x)*.
- One icon set everywhere (Lucide line icons) instead of mixed symbols (◧ ↶ ⓘ 🗑 ▤ ✎ ⤓ ✕ …).
- Calmer list: serif paper titles, softer table, sidebar on the page ground. *+ PDF*, *+ Tag*, *+ Write* and the delete icon show when you point at (or tab into) a row.
- The disabled *AI* button is gone until the AI bridge exists.

## [1.6.0] - 2026-12-21
### Added
- **PDF reader has its own address:** Back closes it; **Ctrl+click / middle-click** on 📄 PDF (or *PDF ▾ → Open in new tab*) opens the reader alone in a new tab, titled with the paper.
- **Tabs stay in sync:** a change saved in one tab (e.g. a highlight in the reader tab) shows in the other tabs right away.
- **Search in PDF:** every occurrence is marked, the current one is shown in the middle; *n of N*, ↑ ↓, Enter / Shift+Enter, Esc. **Ctrl+F** opens it.
- **Clicking a paper title opens the paper in the app** (Ctrl+click: in a new tab). The publisher / arXiv page is the ↗ next to the DOI.
- The paper's *added* date and source are in the editor's header.
### Removed
- The green *added* pill in the list (Filter ▾ → *Added by me* still finds them).
### Fixed
- Browser find (Ctrl+F) counted words in the paper list hidden behind the PDF (e.g. "41 matches" for a word not in the PDF), and couldn't jump inside the PDF.
- Dragging the PDF's scrollbar jumped back to the top.
- Going Back with the PDF open left an empty screen.

## [1.5.0] - 2026-12-08
### Added
- **Arrange tags:** drag a tag chip in the filter bar onto another, or use ⠿ / ↑ ↓ in *Tags ▾*. The order is synced and used everywhere (filters, each paper's tags, "Tag this page"). New tags go to the end.
- **Floating sticky notes:** drag by the top bar, resize from the corner, minimise to a 📌 tab (bottom right), colours on hover. Position and size are synced.
- **ⓘ Database info** in the top bar: the numbers (in the list, my tags, …). The stats bar is now off by default; *Always show on the page* (ⓘ or View ▾) brings it back, per device.
- **Emoji picker** for a database's icon (New database and Settings): 7 groups, ~250 emoji, plus *type or paste any emoji*.
- *Tags ▾*: unused tags are marked, and **Remove unused tags** clears old leftovers.
### Changed
- **Tag typos:** removing a tag from its last paper deletes the tag too (one action; Undo brings it back).
- **Dropped PDFs:** a paper's title must appear *as a phrase* (words in order) on the PDF's first page to match. Before, a related paper whose abstract used all the same words could match the wrong paper.
- A dropped PDF that matches a paper which already has a (different) PDF now asks: **Replace its PDF**, **Add as a new paper**, or **Skip**, instead of an "Already exists" error.
### Fixed
- Pop-ups (menus, pickers) opened inside a dialog now show above it.

## [1.4.0] - 2026-12-03
### Added
- **Copy to… / Move to…** for ticked papers: to a new or an existing database, with notes, tags, column values, highlights and PDFs. Papers already there: choose *Replace* (old one to that database's Trash) or *Keep old*, per paper or for all. Move takes them out of this database (Undo brings them back).
- **View ▾** above the table: tick which columns show (Date, Venue, DOI, Tags, My notes, #, and my columns), rows per page, reset widths. Synced.
- **Recent** (sidebar): papers you opened, read (PDF) or edited, newest first, grouped by day; filter All / Read PDF / Edited / Opened. Synced through `recent.json` (not in History). Filter ▾ → *Recently used*: Today / 7 days / 30 days.
- **📌 Sticky notes** on the list page: several cards per database, Markdown + LaTeX, colours, fold away (remembered). Undoable.
- Module hooks `listPanels`; `listButtons` ctx gets `selected` / `clearSelection`. Storage: side files (`readSide` / `writeSide`).
### Fixed
- After the laptop was locked (sign-in hour over), clicking a paper / PDF no longer says "Session expired": that click renews the Google pass (the small window flashes once) and the action goes on.

## [1.3.0] - 2026-12-02
### Added
- **Fold the left sidebar** to an icon rail: ◧ in the top bar or **Ctrl+B** (outside text boxes). Remembered on this device.
- **Resize table columns:** drag a header's right edge (or focus it and use ← →). Widths are saved in the database (synced to every device); double-click resets one.
- **PDF ▾ menu** on a paper's PDF: *Replace PDF…* and *Remove PDF*. The old file and its highlights go to Trash (Undo / Restore bring them back).
- **Wrong-PDF warning:** attaching or replacing a PDF on a paper checks DOI, arXiv id and title first. If they don't match: *Is this the right PDF?* with what the PDF looks like → *Attach anyway* / *Cancel*.
- `docs/TODO.md`: ideas to build later.
### Changed
- Long tags wrap inside narrow columns. Landing text: "Tag, note and annotate papers".

## [1.2.1] - 2026-11-29
### Fixed
- The small Google sign-in window no longer flashes up by itself during background sync. When the 1-hour Google pass runs out, sync pauses quietly: **Sync paused · Resume** (chip + a calm info bar). Edits wait on this device; one click on Resume renews and pushes them.

## [1.2.0] - 2026-11-29
### Added
- **Delete papers:** 🗑 on each row, or tick rows → **Delete selected**. An Undo pop-up appears; deleted papers stay in **Trash** (Restore) for 30 days.
- **Trash auto-clear:** entries older than 30 days leave for good when a database opens (their PDFs are deleted in Drive). *Empty trash* still clears at once.
- **Tags ▾** and **Columns ▾** floating panels above the table (create, rename, colour, choices, templates, delete).
- Editor: **🗑 Delete paper**.
- Module hooks `listButtons`, `onOpen`.
### Changed
- **Not required removed.** Saved ticks become the tag **Not required** (one undoable action, on open), and imports do the same. Nothing is lost.
- Row checkboxes now select papers (bulk tag / delete). "Tag this page" tags the selection when there is one.
- **My tags** and **My columns** left the sidebar (now the panels). Old links open the list.
- CSV / Markdown exports drop the empty "Not required" column.

## [1.1.0] - 2026-11-29
### Added
- **Filter ▾** on the list page: My tags stay on the page; notes, columns, year, type, auto tags and *Added by me* move into one panel. Active hidden filters show as chips (✕ clears one group).
- **Pin** any filter group to the page (in the panel, or Settings → List filters). App-wide setting.
- Module hook `filterGroups` (docs/ARCHITECTURE.md).
- Export **Save to folder…** (Chrome / Edge): `bundle.json` + `papers.csv` + `pdfs/`. Import reads the folder back.
- Full backup with PDFs (.zip) now also holds a readable `papers.csv`.
- Local tool `tests/unit/real-subset.test.ts`: desktop library → import file with only the papers you worked on.
### Changed
- The "Kind" filter is now called "Type".

## [1.0.0] - 2026-11-28
First complete release: every feature of the desktop app, plus Drive sync, offline PWA, PDF viewer with highlights, and import / export.
### Added
- Phase 10: command palette (**Ctrl+K**): views, databases, open a paper by title, add paper / PDFs, undo / redo, theme, export, module commands.
- Theme switcher (Settings → Look, per device): Light / Dark / System, presets *Calm blue*, *Teal*, *Paper* (warm reading) and *High contrast*.
- Accessibility: "Skip to content" link; all motion off with "reduce motion"; axe WCAG 2.1 AA audit of every main screen in light and dark, now in CI.
- Performance test: 5000 papers (with notes, tags, columns): search < 0.4 s incl. typing pause, filter / sort ≈ 40 ms.
### Changed
- Darker "subtle" text colour (≥ 4.5:1 contrast on every surface).
- Import / export code loads only when opened; the editor preloads in the background, so the first keystrokes are never lost.
- Home cards update their paper / note counts as soon as you leave a database.

## [0.10.0] - 2026-11-28
### Added
- Phase 9: installable PWA (`vite-plugin-pwa`): manifest, icons, the whole app shell precached (lazy chunks, fonts, KaTeX, MathJax, pdf.js worker), so it opens and works offline. **Install app** in the account menu / Settings when the browser offers it.
- "New version available → Reload" prompt (the new version waits for your click); one-time "Ready to work offline" note; hourly update check.
- Offline start: without internet the app opens this device's copy with your last account; edits wait in IndexedDB and sync when back online (then a silent sign-in, or the "Sign in again" bar). Offline banner; the sync chip switches to "Offline, n waiting" as soon as the connection drops.
- Conflict review: "n conflicts: review" under the sync chip and a Conflicts view (shown only when there are conflicts): both versions rendered side by side, Keep this device's / Use the other / Keep both, each one undoable action.

## [0.9.0] - 2026-11-28
### Added
- Phase 8: import / export framework. Canonical `rl-interchange/1` bundle; importer registry (`src/importers/<id>/`) and exporter registry (`src/exporters/<id>/`), one folder per format.
- Import wizard (Home → Import, Settings → Import into this database): pick files or a folder, auto-detect the format, CSV/TSV column mapping, preview counts, warnings and duplicates, new database or merge (keep mine / take theirs / keep both), apply as one undoable action with PDF upload progress.
- Importers: desktop library folder (`research-library-1`, incl. PDFs and the old event log as read-only "Imported history"), offline backup (`icl-backup-1`), `rl-interchange` JSON/zip, CSV/TSV, BibTeX, RIS.
- Exporters: full backup (`.rl.json` or `.rl.zip` with PDFs, optional history), BibTeX, RIS, CSV (all fields + columns + notes), Markdown zip (one file per paper with highlights). Whole database or current filter.
- History → "Imported history" (read-only).
### Fixed
- Duplicate detection by title ignored numbers ("Part 1" = "Part 2"); numbers now count, and papers inside one import only match each other by id / DOI / arXiv / OpenAlex id.

## [0.8.0] - 2026-11-28
### Added
- Phase 7: PDFs. Ways in: drop anywhere on the window, **+ PDFs** (choose files / import a folder), **+ PDF** on a row.
- Inspect in the browser (port of desktop `pdfinfo.js`, pdf.js lazy-loaded): SHA-256, DOIs from pages 1–2, arXiv id, title (PDF metadata or largest-font text), first-page text.
- Matching (port of desktop pdf module): local DOI → arXiv → title (≥ 0.9 or title words in page 1); else online lookup and auto-add when a candidate fits the PDF; else a review card in Add paper (adding it attaches the PDF).
- Rules: same file (hash) or the paper already has a PDF → "Already exists", not added.
- Resumable upload to the database's `pdfs/` folder, named by pattern (`{year}_{title}` default; `{venue}`, `{id}`); Attach PDF is one undoable action; Undo / Revert / Restore move the file between `pdfs/` and `trash/` in Drive; Empty trash deletes trashed PDFs; Delete for good moves the PDF to trash.
- Settings → PDFs: name pattern, **Rename all PDFs to pattern** (one undoable action), offline cache size (default 500 MB, LRU) and Clear cache.
- PDF log panel: Reading… / Uploading n % → added / attached / already exists / to check / failed, with a summary line and Open.
- Viewer: lazy pages with a selectable text layer, thumbnails, zoom / fit width, search, download; highlights in 5 colours with Markdown + LaTeX comments; highlights panel (click to jump, recolour, delete), export highlights to Markdown; `has:highlights` search. Opens full screen from 📄 PDF, or beside the notes in the editor (**Open PDF** split view).
- PDF files are cached for offline reading (Cache Storage).

## [0.7.0] - 2026-11-28
### Added
- Phase 6: **+ Add paper** panel. Paste DOIs, arXiv IDs or links, OpenAlex W-ids or titles (one per line), Ctrl+Enter or Find. Lookup chain OpenAlex (DOI / W-id / title search) → Crossref (DOI) → DataCite (arXiv and other DOIs), ported from the desktop module (`parse`, `lookup`, `dupOf`, `sim`).
- Editable result cards (title, date, kind, venue, DOI/ID; authors, link, abstract), other matches in a dropdown, weak title matches and duplicates (same pid, DOI, arXiv, OpenAlex id or normalised title) flagged and unticked; "Type it in"; **Add selected** = one undoable action; "Show added papers".
- Abstracts: from OpenAlex (`abstract_inverted_index`) or Crossref (JATS stripped) / DataCite; fetched automatically for new papers that came without one; Settings → Lookups → **Fetch missing abstracts** (one request at a time, progress, Stop). Abstracts are searchable (`abstract:`).
- Settings → Lookups: OpenAlex email (sent as `mailto=` for the polite pool), stored app-wide in the registry.
- `useAddPaper().review(card)` lets other modules (PDF ingest, Phase 7) put a card in the panel.

## [0.6.0] - 2026-11-28
### Added
- Phase 5: History view. Every action newest first, read from the whole log in Drive plus unsent changes; readable descriptions (desktop `evText`), who did it (you / undo / redo / revert / restore / import / AI), expandable details, Show older, Refresh. **Revert** any action, also from earlier sessions; Undo brings it back.
- Trash view: deleted items still gone (latest deletion per item), **Restore**, **Empty trash** (two clicks) writes a `purge` line; the log keeps everything.
- Daily backups: list (newest 30) and **Restore** a backup as one undoable action.
### Changed
- A daily backup now stores the data as it was **before** that day's first save (like the desktop app); empty databases are not backed up.
### Fixed
- Editor: reopening a paper that already had text showed an empty source pane (the preview was right). Typing there could overwrite the note. The saved text now loads into the source.
- "Load 50 sample papers" from the empty list is recorded as an import.

## [0.5.0] - 2026-11-28
### Added
- Phase 4: My columns view. Create text, number, yes/no, choice, date, link and template (form) columns; one-click suggestions (desktop list: Paper card, Robot, DOF, Loop rate, Experiment, Stability / passivity proof, Env. stiffness range, Control law, Code available); rename, retype, edit choices, reorder (drag or ↑↓), show/hide in the table, filled count, delete with confirm (removes the values too).
- Inline editing in the table for every type; "+ New choice…" adds a choice and sets it in one undoable action; links show ↗.
- Template columns: view mode shows only filled labels (text and choice labels as Markdown + LaTeX); edit mode shows all labels plus "+ Add label" (applies to every paper). Text labels have a mini formatting bar (B, I, U, S, colour, highlight, `$x$`, `$$`, bullet, code, link, Big editor ⤢), the same shortcuts and a live preview. Labels can be renamed, retyped, reordered and deleted in My columns.
- Editor: "My columns for this paper" is now fully editable (all non-text columns and template forms).

## [0.4.0] - 2026-11-27
### Added
- Phase 3: rich-text pipeline (`src/rich/markdown.ts`), a port of the desktop `mdToHtml`: math placeholders → colours/highlights/underline → marked 12 (GFM, breaks) → DOMPurify → math back. Same syntax and regexes as the desktop app.
- Math: KaTeX (bundled), lazy-loaded self-hosted MathJax 3 for anything KaTeX can't render, raw `$…$` text if both fail (never crashes). Rendered HTML cached per `pid::field`.
- Notes and text columns render as Markdown + LaTeX in the table (click to edit, Show all for long text).
- Editor: large slide-over, CodeMirror 6 source | live preview; Prev/Next through the filtered list; Not required checkbox; writing tabs (My notes, text columns, `Template › Label` text labels); toolbar (B, I, U, S, text colour, highlight, heading, bullet, numbered, to-do, quote, code, link, rule, `$x$`, `$$ Eq $$`, help); shortcuts Ctrl+B/I/U/K, Ctrl+Shift+H, Ctrl+M, Ctrl+Shift+M; abstract (collapsible); "My columns for this paper" (read-only until Phase 4). Saves 0.5 s after typing and when moving away.
- Optional local test `RL_REAL_LIBRARY=… npm test` renders every note and formula of a real library (skipped in CI).
### Changed
- The editor (CodeMirror) is loaded on first use; main bundle 813 kB (252 kB gzip).

## [0.3.0] - 2026-11-27
### Added
- Phase 2: paper list. Table with sticky header that scrolls in its own box; sort by any header (date newest first, empty column values last); pages (rows per page in Settings, default 100).
- Search over title, venue, DOI/IDs, authors, abstract, my tag names, auto tags, notes and all column values (template labels too). Advanced syntax: `"phrase"`, `AND`/`OR`/`NOT`/`-term`, `( )`, `title: venue: author: tag: note: abstract: id: kind:`, `year:2025`, `year:2023..2025`, `year:>2023`, `col:"Robot"=UR5e`, `col:DOF>6`, `col:Robot~ur`, `has:notes|pdf|tags|abstract|highlights|cols`, `is:added|excluded|tagged`. Help popover; `/` focuses search.
- Filters: my tags (+ No tags), notes, column (filled/empty/contains/equals/>/<), auto tags, year chips from the data, kind, Added by me; Clear filters.
- Tick → Not required and back; Delete for good (added papers, two clicks).
- Tags column: + Tag (creates a tag in the next of 8 colours), × to remove. My tags view: create, rename, recolour, usage, Show papers, delete with confirm.
- Bulk: Tick all on this page, Tag this page, Copy shown rows (TSV, desktop column order).
- Module registry (`src/modules/registry.ts`): views, settings sections, toolbar buttons, row badges, search fields, filters. AI module stub (disabled "✦ AI").
- "Load 50 sample papers" (made-up, DOI prefix 10.5555).
### Changed
- Ctrl+Z / Ctrl+Shift+Z also work when a checkbox or button has focus (only text boxes keep their own undo).

## [0.2.1] - 2026-11-27
### Fixed
- Sign-in without the Google Drive checkbox ticked (granular consent) gave a raw "403 insufficient scopes" error. The app now detects it, explains which box to tick, and asks Google for consent again. A 403 scope error from Drive shows the "Sign in again" bar.

## [0.2.0] - 2026-11-27
### Added
- Phase 1: Sign in with Google (token model, `drive.file` only, token in memory; silent re-sign-in with the last email, "Continue as …" when the browser blocks it; non-blocking "Session expired" banner).
- Storage: `StorageAdapter` with `DriveAdapter` (REST v3, appProperties lookup, multipart JSON, resumable PDF upload, backoff on 403/429/5xx, re-auth on 401) and `MemoryAdapter` (tests / e2e).
- Local-first: IndexedDB (Dexie) working copy + outbox per database.
- Core: `apply(ops, meta)` with before/after, all-or-nothing, 600 ms grouping, undo/redo/revert; ULID+device event ids; Zod schemas; `MIGRATIONS` tables with read-only for newer data.
- Sync engine: debounced push (2 s, and on tab hide), pull on open/focus/60 s, chunked history log (2000 events / 1 MB), crash replay, 3-way merge (last writer wins; text conflicts kept local + stored in `conflicts`), daily backups (30), "Deleted in Drive → Recreate".
- Registry (`_app/registry.json`), rebuilt from Drive folders if lost.
- Home: database cards (papers, notes, last opened), New (Empty / Tags + columns from / Full copy), Rename, Duplicate, Archive, Delete (Drive trash, two-step).
- Database shell: sidebar (switcher, views, sync chip), top bar (Undo/Redo, Ctrl+Z / Ctrl+Shift+Z), stats header, Settings (name, colour, icon, version, sign out).
- e2e build mode (`--mode e2e`): fake sign-in + in-memory Drive.

## [0.1.0] - 2026-11-27
### Added
- Phase 0 skeleton: Vite + React + TypeScript (strict), hello page with version + build date.
- Design tokens (`src/theme/tokens.css`) with light/dark/system and a `teal` preset; self-hosted fonts.
- Strict CSP meta tag in the built page.
- Vitest + Playwright; CI (typecheck → lint → unit → build → e2e) and GitHub Pages deploy.
- Docs: README, AI_RULES, ARCHITECTURE, DATA_FORMAT, GOOGLE_SETUP, THEMING, IMPORT_EXPORT.
