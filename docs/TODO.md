# To do later

Ideas agreed with the owner but not built yet. Newest first. Move an item to `CHANGELOG.md` when it ships.

| Added | Item | Needs | Notes |
|---|---|---|---|
| 2026-12-02 | **AI check of uploaded PDFs** beyond DOI / title: scanned PDFs (no text), title in an image, preprint vs. published version with a different title | AI (Phase 11 bridge) or OCR | Today (1.3.0) the app warns when the DOI / arXiv id / title doesn't match, and renames to `Year_Title.pdf`. Scanned PDFs can't be checked yet: the warning says so. |
| 2026-11-29 | **Silent sync forever** (no hourly *Resume*) | Free Cloudflare Worker holding the OAuth client secret + refresh token | Owner said "not now". Secret must never be in the repo. |
| 2026-11-28 | **Phase 11: Claude copy-paste bridge** — find papers, fill columns / templates from a PDF, draft notes, bulk tagging | — | Stub in `src/modules/ai/`. Reply validated by a schema, previewed as a diff, applied with `by: 'ai'` (undoable). |
