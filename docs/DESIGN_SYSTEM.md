# Design system

Premium, calm, minimal. Large figures, generous whitespace, rounded cards, restrained motion, light and dark modes. Inspired by modern wallet and finance apps without copying any brand.

## Tokens

Source: `src/theme/tokens.ts` (TypeScript) mirrored in `tailwind.config.js` (a test keeps them in sync).

| Token | Light | Dark |
| --- | --- | --- |
| Primary | `#16A34A` | `#16A34A` |
| Background | `#F7F8F7` | `#101210` |
| Surface | `#FFFFFF` | `#1A1D1A` |
| Surface muted | `#F0F1F0` | `#232623` |
| Text | `#171717` | `#F5F5F5` |
| Secondary text | `#737373` | `#A3A3A3` |
| Warning | `#F59E0B` | `#F59E0B` |
| Danger | `#DC2626` | `#DC2626` |

Tailwind names: `bg`, `surface`, `surface-muted`, `line`, `ink`, `ink-2`, each with a `-dark` variant used as `dark:bg-bg-dark` etc.; `primary`, `warning`, `danger` and `-soft` tints. Radii: `rounded-card` (24), `rounded-control` (16).

## Typography (`T` component)

`display` 44/50 bold · `hero` 34 · `title` 24 · `heading` 17 semibold · `body` 15/22 · `label` 13 uppercase · `caption` 13/18. Tones: default, secondary, primary, warning, danger, inverse.

## Components (`src/components/ui`)

`Screen` (safe area, header with back, scroll, sticky footer), `Section`, `Card` (pressable variant; custom `bg-` replaces surface), `Button` (primary, secondary, ghost, danger; loading/disabled), `Field`, `MoneyField` (integer-safe parsing), `Segmented`, `Chips`, `Row`, `IconCircle`, `ProgressBar` (usage tone), `StatusPill`, `Notice`, `MockBadge`, `EmptyState`.

Finance components: `CategoryPicker` (sheet with nested categories), `AccountPicker`, `BudgetLine`, `TransactionRow`. Scan: `CaptureStep`, `Analyzing`.

## Rules

- **Status never relies on colour alone.** Pills and checks always pair an icon with words ("Over a limit", "Fits, but it's close").
- Progress bars carry accessibility labels with the percentage.
- Every interactive element has `accessibilityRole` and a label.
- Progressive disclosure: calculation details sit behind "How is this calculated?"; advanced setup is optional.
- Supportive copy: "You have ₱305 left today", "Tomorrow's allowance adjusts automatically". No shaming language.
- Estimated values are marked "≈ estimate" / "Estimated price" with ranges.
- Mock and demo data always show the amber `MockBadge`.

## States

Loading (`Analyzing`, button spinners), empty (`EmptyState`), error (`Notice tone="danger"` with a manual-entry path), offline (Phase 6).
