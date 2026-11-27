# Import / export

> Status: **planned** (Phase 8). Each format is one folder; the core never changes to add a format.

## Interchange format `rl-interchange/1`
```jsonc
{
  "schema": "rl-interchange", "version": 1,
  "exportedAt": "ISO", "app": "research-library-web@x.y.z",
  "database": { "name": "…", "settings": { … } },
  "collections": { "papers": {…}, "notes": {…}, … },        // canonical, see DATA_FORMAT.md
  "files": [ { "pid": "W1", "name": "2025_Title.pdf", "sha256": "…", "size": 123, "ref": "pdfs/2025_Title.pdf" } ],
  "history": [ … ]                                          // optional
}
```
- Plain `.json`, or a `.zip` with the JSON plus `pdfs/`.

## Importer = one folder `src/importers/<id>/`
```ts
export const importer: Importer = {
  id: 'bibtex-1',
  label: 'BibTeX',
  version: 1,
  accepts: { extensions: ['.bib'], mime: ['application/x-bibtex', 'text/plain'] },
  detect(files): number,                                 // confidence 0..1
  async parse(files, ctx): Promise<InterchangeBundle>,   // ctx: progress, warnings
};
```
Register it in `src/importers/index.ts` (one line).

The shared wizard does the rest:
1. Detect the format.
2. Preview the counts and duplicates.
3. Choose a new database or merge into an existing one (keep mine / take theirs / keep both).
4. Apply as **one undoable action** (`by:'import'`).

## Exporter = one folder `src/exporters/<id>/`
```ts
export const exporter: Exporter = {
  id: 'csv', label: 'CSV', version: 1,
  scopes: ['database', 'filter'],
  async run(db, scope, ctx): Promise<Blob | string>,
};
```

## Planned formats
| Importer | Source |
|---|---|
| `research-library-1` | desktop library folder: `library.json` + `papers/*.pdf` + `.history/events.jsonl` |
| `icl-backup-1` | offline page backup (`out`, `ptags`, `tdefs`, `notes`, `cdefs`, `cvals`, `added`) |
| `rl-interchange-1` | our own export (JSON or zip) |
| `csv-1` | CSV/TSV, with a column-mapping step |
| `bibtex-1` | BibTeX |
| `ris-1` | RIS |

| Exporter | Output |
|---|---|
| `rl-interchange` | full backup, optional zip with PDFs |
| `bibtex` | whole database or current filter |
| `csv` | all fields + my columns (`Template › Label` flattened), notes as Markdown |
| `markdown` | one file per paper, zipped |
| `tsv-clipboard` | shown rows |

## Desktop mapping (`research-library-1`)
- `papers/{pid}.row` + `added/{pid}` → `papers/{pid}`. `origin` is `seed` for base rows and `lookup` / `manual` / `pdf` for added ones.
- `row` = `[pid, date, title, venue, kind, ref, link, autoTagIdx[]]`. Auto-tag indices map to names from a static table in the importer.
- `files/{pid}.path` (`papers/…pdf`) → upload to `pdfs/`, giving `{driveId, path}`.
- `.history/events.jsonl` → read-only "Imported history".

## Tests (required for every format)
- Use synthetic fixtures in `tests/fixtures/<id>/`.
- Include a **round-trip** test: export → import gives identical data.
