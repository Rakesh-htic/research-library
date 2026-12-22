# AI rules: read before every change

These rules apply to every edit to this repo, whether a human or an AI makes it.

## 1. Never break what exists
- **New features are added on top.** Existing behaviour and saved data must keep working.
- Don't rename, remove or re-type a stored field. Add a new field instead, or use a migration (§2).
- Keep the rich-text syntax 100 % compatible (see `docs/DATA_FORMAT.md` → Rich text). Old notes must render the same.
- Keep ids stable: `W…`, `S2:…`, `DOI:…`, `M:…`, `t…`, `c…`, `f…`.

## 2. Any format change = version bump + migration + test
- Stored documents have `schema` + integer `version`: registry, snapshot and exports.
- Add `MIGRATIONS[n]`, which upgrades `n-1 → n`. **Never edit an old migration.**
- Back up before migrating.
- Data written by a newer version is **read-only** in an older app.
- Add a unit test that migrates a fixture from the old version.
- Update `docs/DATA_FORMAT.md`.

## 3. New features go in modules
- Put features in `src/modules/<name>/` and register them through the module registry.
- Change the core only to **add a hook**, and document the hook in `docs/ARCHITECTURE.md`.
- New import/export formats are one folder each in `src/importers/<id>/` or `src/exporters/<id>/`. See `docs/IMPORT_EXPORT.md`.
- The UI never calls Google Drive directly. All persistence goes through `StorageAdapter`, and every change goes through `apply(ops, meta)`.

## 4. Styling
- Colours, fonts, radii, spacing and shadows come only from `src/theme/tokens.css`. Never hard-code them. See `docs/THEMING.md`.
- Text must keep ≥ 4.5:1 contrast (axe checks it). New commands go in a module's `commands` (they appear in the Ctrl+K palette).

## 5. Test before committing
```bash
npm run check        # privacy → typecheck → lint → unit + coverage → build → size → audit → e2e
```
The quality gates (each one fails the check, here and in CI):
- **Privacy scan** (`scripts/secrets.mjs`): no keys, tokens or real email addresses in tracked files. Tests use `@example.com` / `@example.org`.
- **Lint**: strict rules, including type-aware ones for `src/` (no unhandled promises, no `any`, no `eval`, no `console.log`).
- **Coverage floor** (`vite.config.ts` → `coverage.thresholds`): logic files (`src/**/*.ts`) and a higher floor for `src/core`. Raise it when you add tests; never lower it.
- **Size budget** (`scripts/size-budget.mjs`): first load and total, gzipped. Load big new code on demand; raise the budget only on purpose.
- **Security audit** (`scripts/audit.mjs`): shipped libraries must have no moderate, high or critical advisories. Developer-tool advisories are warnings.
- All tests must pass. Add tests for new behaviour.
- Keep the accessibility audit (`e2e/a11y.spec.ts`) and the 5000-paper test (`e2e/perf.spec.ts`) green.
- Use synthetic fixtures only, in `tests/fixtures/`.

## 6. Privacy: this repo is PUBLIC
- **Never commit personal data:** real `library.json`, notes, PDFs, event logs, seeds, tokens or emails.
- Real data is only for local manual tests, from the gitignored `local-import/` folder.
- No secrets anywhere. The OAuth Client ID is public; a client secret is never used.
- The access token stays in memory only. Run all rendered HTML through DOMPurify.

## 7. Paperwork
- Update `CHANGELOG.md` under **Unreleased** (or the new version).
- Use semantic versioning in `package.json`. Settings shows the version and build date.
- Keep UI text short, like slides. Write equations in LaTeX.
- Ask the owner before starting when a request is unclear.
