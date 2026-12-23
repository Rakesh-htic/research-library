# Data format

> Binding since Phase 1: registry, snapshot, events. Collections become binding when their phase ships. Changes only by version bump + migration (see `AI_RULES.md`).

## Versions
| Document | `schema` | `version` |
|---|---|---|
| Registry | `rl-registry` | 1 |
| Database snapshot | `research-library-web` | 2 (2.5: `log.writers`, `stamps`) |
| Export bundle | `rl-interchange` | 1 |

- Upgrades go through `MIGRATIONS[n]` (`n-1 → n`), with a backup first.
- If the data has a **newer** version than the app, the app is read-only and shows an "Update the app" banner.

## Drive layout
```
My Drive/Research Library/
  _app/registry.json                 { schema:"rl-registry", version, databases:[{id,name,folderId,created,lastOpened,color,icon}], settings }
  <Database name>/
    database.json                    { schema:"research-library-web", version, dbId, name, created, saved, lastEventId,
                                       eventCount, log:{chunks, writers:{<wid>:[{index,count,v}]}}, stamps:{…}, collections:{…} }
    history/events-<wid>-000001.jsonl  append-only event log of ONE device (2.5), in chunks (~1 MB / 2000 events)
    history/events-000001.jsonl      the single log of databases made before 2.5 (writer ''): read, never written again
    pdfs/{year}_{title}.pdf          PDFs, named by pattern
    trash/                           PDFs removed by delete / undo, until Empty trash
    backups/database-YYYY-MM-DD.json daily snapshot of the data BEFORE that day's first save, newest 30 kept
```
- Files are found by `appProperties`, never by name. Renaming in Drive is safe.
  `rl_kind` ∈ `root, appdir, registry, dbfolder, snapshot, history, chunk, pdfs, trash, backups, backup, pdf`; `rl_db` = database id; `rl_index` = chunk number; `rl_schema` on JSON documents.
- `eventCount` = number of log lines already contained in `collections` (all writers). Per writer, lines beyond `log.writers[wid]` are replayed on load (crash safety: the log is written before the snapshot).
- **Many writers (2.5):** each device (`wid`, random per account + database + browser; chunk `appProperties.rl_writer`) appends only to its own log, so two people saving at once never overwrite each other. Events are applied **newest-wins per document**: `stamps["<col>\u0000<docId>"]` = id of the newest event applied; an older event for that document is skipped. A device's clock never goes back: new events are stamped after every event it has seen. Snapshot v1 → v2 migration: `log.chunks` becomes writer `''`.
- Registry entries also carry `archived` and `stats:{papers, notes}`; 2.6: `shared:{owner, drive?}` for a database in someone else's Drive or in a Shared Drive (same `id` as the owner's entry).

## Event (one line in `events-*.jsonl`)
```jsonc
{ "id": "<ULID>-<deviceId>", "t": "ISO time", "act": "<action id>", "by": "user|undo|redo|restore|revert|import|ai",
  "label": "optional", "ref": "optional act id", "who": "optional: the signed-in account (2.5)",
  "op": "set|del", "col": "notes", "docId": "W123", "before": {…}|null, "after": {…}|null }
// file ops:  { …, "op": "file", "kind": "upload|move|trash|rename", "from": "pdfs/a.pdf", "to": "trash/a.pdf", "driveId": "…" }
// purge:     { …, "op": "purge", "acts": ["…"] }   (Empty trash; the log keeps everything)
```

## Collections
Document id = paper id (`pid`) unless stated otherwise. Ids are kept from the desktop app:
- paper ids: `W…` (OpenAlex), `S2:…`, `DOI:<doi with / → ~>`, `M:<time>` (typed in)
- tag ids `t…`, column ids `c…`, template field ids `f…`

| Collection | Doc |
|---|---|
| `papers/{pid}` | `{title, date, year, venue, kind: Journal\|Conference\|Preprint\|Thesis\|Other, doi, arxiv, openalexId, s2Id, link, authors[], abstract?, autoTags[], origin: seed\|lookup\|manual\|pdf\|import, source, addedAt}` |
| `excluded/{pid}` | `{title, date, ref}`: **legacy** *Not required* tick (≤ 1.1). Turned into the tag "Not required" when a database opens and on import (`src/core/notRequired.ts`). Not written any more. |
| `papertags/{pid}` | `{tags:[tagId]}` |
| `tagdefs/{tagId}` | `{name, color: 0..7 or "#rrggbb", order?}` — `order` set by arranging (drag); tags without it follow A→Z. A tag removed from its last paper is deleted with it (same action). |
| `notes/{pid}` | `{text, updated}` |
| `coldefs/{colId}` | `{name, type: text\|number\|yesno\|choice\|date\|link\|template, options[], fields[{id,label,type,options[]}], order, hidden}` |
| `colvals/{pid}` | `{vals:{colId: value}}`; number → number, yes/no → `'yes'`/`'no'`, date → `'YYYY-MM-DD'`, choice/text/link → string, template → `{fieldId: value}`. Empty values are removed; a paper with no values has no doc. |
| `files/{pid}` | `{driveId, path:'pdfs/<name>.pdf', sha256, size, orig, added, title}`; Drive file has appProperties `rl_kind:'pdf', rl_db` |
| `annotations/{annId}` | `{pid, page, rects:[[x,y,w,h] 0..1], quote, color, comment, created, updated}` |
| `autotagdefs/{idx}` | `{name}`: labels for `papers.autoTags` |
| `imported/history` | `{sources:[{app, importedAt, events:[…]}]}`: read-only log brought in by an import |
| `conflicts/{id}` | `{col, docId, path[], local, remote, t}`: a text field changed on two devices; local kept, remote saved here for review |
| `marks/{pid}` | paper marks: `{status?: stepId, stars?: 1..5, flags?: flagId[]}`. Steps and flags per database in `settings/db.marks = {statuses: [{id,name,color}], flags: [...]}` (defaults: To read · Reading · Read · Cited; Important · Must cite · Revisit). Travels with its paper (Trash, export, copy / move, merge). |
| `pmarks/{pid}\|{email}` | personal marks (2.7): `{pid, who, status?, stars?, flags?}`, one per person and paper. Used only when `settings/db.marks.personal` is `true`; until a person sets their own, they see `marks/{pid}`. An empty doc means "cleared" (kept, so the shared mark doesn't come back). Goes with its paper (`pid`). Older apps ignore this collection, so no snapshot version bump. |
| `inks/{id}` | one handwritten stroke: `{pid, where: "pdf"\|"sketch", page, tool: "pen"\|"hl", pen?: "fountain"\|"ball"\|"pencil", color, size, pts: [x, y, pressure, …]}` (x, y in 0..1 of the page; `pen` since 2.12, missing = fountain, older apps draw every pen alike). Travels with its paper. |
| `inkitems/{id}` | a text box or image on a pen-notes page (2.13): `{pid, where: "sketch", page, kind: "text"\|"image", x, y, w, h, text?, color?, size?, media?}`. Box in 0..1 of the page (x, w of the width; y, h of the height); `size` = text px on a 600 px wide page; `media` = the `media/{id}` of an image (that media doc has `onPage: true` and is not listed with the paper's media). Travels with its paper; older app versions keep but don't show them. |
| `media/{id}` | an image / video of a paper (file in the database's `media/` folder: `{pid, kind: "image"\|"video", name, path: "media/…", driveId, size, mime, caption, added}`) or a video link (`{pid, kind: "link", url, caption, added}`, YouTube / Vimeo). Deleting moves the file to `trash/`. |
| `sketches/{pid}` | the paper's pen-note pages: `{pages, ratio?, paper?: ("dots"\|"lines"\|"grid"\|"blank")[]}`. `ratio` = page height / width (2.12: new pen notes are A4, 1.4142; missing = 1.3, pages made before 2.12). `paper[i]` = page i+1's paper (missing = dots). |
| `stickies/{id}` | floating sticky note: `{text (Markdown + LaTeX), color 0–7, order, x, y, w, h (px, window), min (minimised), updated}` |
| `settings/db` | per-database settings: `{rowsPerPage, pdfPattern, colWidths?: {key: px}, hiddenCols?: string[], views?: {id, name, q, f}[], marks?, noteTemplate?: string[], details?: {templates: [{id, name, order: sectionId[], hidden: sectionId[]}], default: templateId, byPaper: {pid: templateId}}}` (details = paper panel templates, 2.10: which sections show and in what order; sections a template doesn't list appear at their usual place) (noteTemplate = the reader's note section tabs; default Summary · Problem · Method · Results · Limitations · My ideas · Quotes) (views = saved views: search text + list filters) (column keys: `date`, `title`, `venue`, `ref`, `tags`, `c:<colId>`, `notes`; more keys added by later phases) |

Modules may add new collections.

## Rich text (must stay 100 % compatible with existing notes)
| Write | Result |
|---|---|
| `**b**` `*i*` `~~s~~` `` `c` `` | Markdown (GFM, line breaks on) |
| `++u++` | underline |
| `{red\|text}` | colour: red, orange, green, blue, purple, teal, gray |
| `==text==` | yellow highlight |
| `{hl-green\|text}` | highlight: yellow, green, blue, pink, orange |
| `$…$` / `$$…$$` | LaTeX (inline / display) |
| `\$` | literal dollar |

Pipeline:
1. Pull out math into placeholders.
2. Apply colour, highlight and underline.
3. Run marked.
4. Run DOMPurify.
5. Put the math back and render it (KaTeX, with a MathJax fallback).

## Desktop format (import only)
`library.json` = `{schema:"research-library", version:1, lastSeq, collections}`:
- `papers/{pid}` = `{row:[pid,date,title,venue,kind,ref,link,autoTagIdx[]]}`
- `added/{pid}` = `{row, authors, src, added}`
- the other collections as above

Mapping to the web format is described in `docs/IMPORT_EXPORT.md`.

## Side files (not in the history)
Small JSON files next to `database.json` (`appProperties: rl_kind=side, rl_db, rl_side=<name>`), read / written with `StorageAdapter.readSide / writeSide`. Not versioned with the database and never in the history.

| File | Content |
|---|---|
| `recent.json` | `{schema:"rl-recent", version:1, items:{[pid]: {t, what: "opened"\|"read"\|"edited", opened?, read?, edited?}}}` — newest 300 papers; merged per paper (newest time of each kind wins). Also cached in this browser (`localStorage rl-recent:<dbId>`). |

## Note sections (2.0)
A paper's note is still ONE Markdown text (`notes/{pid}.text`). The reader's section tabs are its `## Heading` parts, matched to `settings/db.noteTemplate` by name (case-insensitive). Text before the first heading is "Other"; headings not in the template are kept untouched. So old notes, search, the list cell and every export see the same text. A highlight sent to the notes becomes `> quote (p. N)` in the *Quotes* section.

## PDF annotations (2.4)
`annotations/{id}` may carry `style`: `highlight` (default, field absent) · `underline` · `strike` · `note` (a comment pinned at `rects[0]`'s x, y; `quote` empty). Older versions show underline / strike as highlights and ignore notes' position.

## Colours (2.3)
Wherever a colour is stored (tags, marks steps / flags, sticky notes, database colour): a palette index `0..7` (theme-aware tokens) **or** `"#rrggbb"`. PDF highlights: `yellow|green|blue|pink|orange` or `"#rrggbb"`. Notes: `{#rrggbb|text}` and `{hl-#rrggbb|text}` besides the named colours; rendered as `data-c` / `data-h` and painted after sanitising (inline styles stay forbidden). Older app versions show a custom colour without its tint.
