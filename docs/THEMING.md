# Theming

All look-and-feel lives in **tokens**. Components never hard-code a colour, font, radius, spacing or shadow.

## Files
| File | What |
|---|---|
| `src/theme/tokens.css` | every token, with light values; dark values in `@media (prefers-color-scheme: dark)` **and** `[data-theme='dark']` (keep both in sync) |
| `src/theme/themes/<name>.css` | a **preset**: overrides only some tokens under `:root[data-preset='<name>']` |
| `src/theme/base.css` | element defaults, font imports (self-hosted via `@fontsource-variable/*`) |

## Mode and preset
- `<html data-theme="light">`, `"dark"` or no attribute (= follow the system).
- `<html data-preset="…">` applies a preset.
- **Settings → Look** switches both per device (`src/theme/theme.ts`, saved in localStorage, applied before first paint). The palette has *Theme: …* too.
- Presets: *(default)* **Atelier** (warm paper ground, ink-blue accent, Newsreader + Inter; 2.0), `blue` (the calm blue of 1.x), `teal` (desktop app), `paper` (warm reading), `contrast` (high contrast).
- To add a preset: create `themes/<id>.css`, import it in `base.css`, and add `{ id, label }` to `PRESETS` in `src/theme/theme.ts`.

## Token groups
- **Typography:** `--font-ui` (Inter), `--font-display` (Newsreader: headings, paper titles), `--font-reading` (Newsreader: notes), `--font-mono`, `--text-xs…2xl`, `--weight-*`, `--leading-*`
- **Spacing:** `--space-1…7` (4 px grid)
- **Shape:** `--radius-sm|md|lg|pill`, `--border-width`
- **Surfaces / text:** `--bg`, `--surface`, `--surface-2|3`, `--overlay`, `--fg`, `--fg-muted`, `--fg-subtle`, `--border`, `--border-strong`
- **Accent / state:** `--accent`, `--accent-hover`, `--accent-soft`, `--focus-ring`, `--success|warning|danger|info` (+ `-soft`)
- **Shadows:** `--shadow-sm|md|lg`
- **Tag colours (0–7):** `--tag-N-bg`, `--tag-N-fg`
- **Note text colours:** `--c-red|orange|green|blue|purple|teal|gray`
- **Note highlights:** `--h-yellow|green|blue|pink|orange`
- **PDF highlights** (on white pages, every theme): `--pdf-h-yellow|green|blue|pink|orange`; PDF page background `--paper`

## Restyle with a prompt
Example: *"Make it look like Linear: darker sidebar, violet accent, tighter spacing."*

The AI should:
1. Add `src/theme/themes/<name>.css` with overrides for light **and** dark.
2. Import it in `base.css`.
3. Never edit component CSS for colours; add a new token if one is missing.
4. Check contrast: text vs background ≥ 4.5 : 1 (AA). `e2e/a11y.spec.ts` (axe) fails the build otherwise.

## Add a token
1. Define it in `tokens.css` (light) and in **both** dark blocks.
2. Use it in components as `var(--name)`.
3. List it above.

## Icons
One set only: [Lucide](https://lucide.dev) stroke icons, through `src/ui/icons.tsx`: `<Ico icon={Trash2} />` (size 16, stroke 1.75, hidden from screen readers unless given `label`). Add an icon by re-exporting it there. No emoji or text symbols as icons (a database's own emoji icon is content, not UI).

## User colours
`src/ui/colors.ts`: a user colour is a palette index (→ `--tag-N-*`) or `#rrggbb` (mixed with `--surface` / `--fg` through `color-mix`, so chips stay readable in light and dark). Pick with `<ColorPicker>` (suggested swatches + the system colour wheel); `<ColorInput>` reports once, on "change".
