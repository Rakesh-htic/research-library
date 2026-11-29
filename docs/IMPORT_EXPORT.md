# Import / export

Each format is one folder. The core never changes to add a format.

## Interchange format `rl-interchange/1`
```jsonc
{
  "schema": "rl-interchange", "version": 1,
  "exportedAt": "ISO", "app": "research-library-web@x.y.z",
  "database": { "name": "…", "settings": { … } },          // settings = settings/db
  "collections": { "papers": {…}, "notes": {…}, … },        // canonical (DATA_FORMAT.md); no `files`, no `conflicts`
  "files": [ { "pid": "W1", "name": "2025_Title.pdf", "sha256": "…", "size": 123, "ref": "pdfs/2025_Title.pdf" } ],
  "history": [ … ]                                           // optional: events, shown read-only after import
}
```
- `.rl.json`, or `.rl.zip` = `bundle.json` + `papers.csv` + `pdfs/<name>.pdf`.
- **Save to folder…** (Chrome / Edge) writes the same files into a new folder `<name>-<date>/`. Import reads that folder back (*Choose a folder…*).
- `papers.csv` is for reading in a spreadsheet; import ignores it.
- Every importer turns its input into this bundle. `src/io/merge.ts` (`planMerge`) turns a bundle into ops for a target database.

## Importer = one folder `src/importers/<id>/index.ts`
```ts
export const importer: Importer = {
  id: 'bibtex-1', label: 'BibTeX (.bib)', version: 1,
  accepts: { extensions: ['.bib'] },
  async detect(files) { return 0..1 },                       // files: {path, name, size, blob}
  async parse(files, ctx) { return { bundle, blobs? } },     // ctx.warn(msg); ctx.mapping (CSV)
};
```
Register it with **one line** in `src/importers/index.ts`.

## Exporter = one folder `src/exporters/<id>/index.ts`
```ts
export const exporter: Exporter = {
  id: 'csv', label: 'CSV', version: 1, scopes: ['database', 'filter'],
  async run(collections, ctx) { return { filename, blob } },  // ctx: name, pids, withPdfs, withHistory, download(fileId), history()
};
```
Optional `folder(c, ctx) → { name, files }` adds **Save to folder…** for that format.

Register it in `src/exporters/index.ts`.

## The wizard (`src/io/ImportWizard.tsx`)
Opened from **Home → Import**, or **Settings → Import into this database…**.

1. **Pick** files or a folder. The format is auto-detected (highest `detect()` wins) and can be changed. CSV/TSV gets a column-mapping step.
2. **Preview** counts: papers, not required (arrives as the tag "Not required"), tags, notes, columns, values, highlights, PDFs, history. It also shows warnings and a duplicates check.
3. Choose **New database** or **Merge into…**. On conflict: **Keep mine** / **Take theirs** / **Keep both** (keep both appends notes and text values, and fills empty fields).
4. **Apply** as **one undoable action** (`by:'import'`). PDFs are uploaded first, with progress, and recorded in the same action.

## Merge rules (`planMerge`)
- **Papers.** The same paper means the same pid, DOI, arXiv id or OpenAlex id. Same normalised title counts too, but only against papers already in the database; papers inside one import never merge by title. Numbers count in titles.
- **Tags** match by name. Paper tags are always unioned.
- **Columns** match by name, and template labels by label. Choice options are unioned. Values follow the conflict policy.
- **Auto tags** match by name; incoming indices are remapped.
- **Highlights** are added. Other module collections: missing docs are added.
- **PDFs** are uploaded only for papers without a PDF, and only if the same file (sha256) is not already there.
- **Imported history** goes to `imported/history` (read-only; shown in History → *Imported history*).

## Formats
| Importer | Reads | Notes |
|---|---|---|
| `research-library-1` | desktop library folder | `library.json` (`papers` + `added`), `papers/*.pdf`, `.history/events.jsonl`. Auto-tag indices use the static list in `autotags.ts`. Pick the **whole folder**. |
| `icl-backup-1` | offline page backup | `out, ptags, tdefs, notes, cdefs, cvals, added`. It has no built-in rows: merge into a database that has them. |
| `rl-interchange-1` | our export | JSON or zip. Refuses newer versions. |
| `csv-1` | CSV / TSV | Mapping step. Our CSV export maps back automatically (`Paper ID`, `Template › Label`, …). |
| `bibtex-1` | BibTeX | Article / inproceedings / thesis / misc; `eprint` (arXiv), `keywords` → tags, `rlid` → id. |
| `ris-1` | RIS | `TY TI AU DA/PY JO/T2 DO UR AB KW`, `ID rl:<pid>` → id. |

| Exporter | Writes |
|---|---|
| `rl-interchange` | full backup (`.rl.json`), or `.rl.zip` / folder with PDFs + `papers.csv`; optional history |
| `bibtex` | whole database or current filter |
| `ris` | whole database or current filter |
| `csv` | all fields + my columns (`Template › Label`) + notes as Markdown |
| `markdown` | one `.md` per paper (metadata, abstract, notes, columns, highlights), zipped with an index |
| TSV to clipboard | List → *Copy shown rows* |

## Tests
- `tests/unit/io.test.ts`: every importer and exporter, with **round trips** (export → import gives the same data), merge policies and dedupe. Synthetic data only.
- `tests/unit/real-import.test.ts`: local check on a real desktop folder, `RL_REAL_FOLDER=…` only; prints counts, never commits data.
