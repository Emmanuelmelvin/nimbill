<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI rules

NimBill's UI follows the 71UI design system that Squadout uses (its type scale, spacing, radius and states), with NimBill's own look: Geist, no red, and two colour themes. The two products share how screens are built, not how they look.

- **Themes.** The signed-in app has a light theme (black and white, no accent colour) and a dark one (near-black, with NIM gold as the one accent). People pick Auto, Light or Dark in Settings; it's saved in the browser and set as `data-theme` on `<html>` by `src/components/Theme.tsx`. Public pages (invoices, receipts, the pay board, cheques, docs, the landing page) always stay light. Every token works in both themes, so screens never check which one is on.
- **Tokens live in `src/app/globals.css`.** Colours: `ink` (text, filled buttons, focus ring), `ink-soft` (filled hover), `paper` (cards and tiles), `canvas` (the app's page behind tiles), `subtle` (tonal wells), `muted` (secondary text), `line` (hairlines), `edge` (control borders), `accent` and `on-accent` (the one leading tile per screen, the goal ring, the overdue outline: black on light, gold on dark), and `dock-*` (the floating tab bar). Never a raw hex or an arbitrary colour in a screen; the one exception is the white square behind a QR code, so it scans in either theme. Errors are inverted; warnings are dashed; status always carries a word.
- **Bento screens.** Home, Board and Wallet are grids of tiles (`src/components/Tiles.tsx`): two columns on phones, four on computers, one `accent` tile leading each screen. A tile screen wraps its content in `.wide` so the column can grow on computers.
- **Radius (Friendly):** buttons, badges, segmented controls and tabs are pills (`rounded-full`), inputs `rounded-lg` (12px), cards `rounded-2xl` (24px), large blocks `rounded-3xl` (32px), inner wells and menus `rounded-xl` (16px). Inner radius = outer radius − padding.
- **Type:** `text-display-lg`, `text-display-md`, `text-headline` (page titles), `text-title-lg`, `text-title`, `text-title-sm`, `text-body-lg`, `text-body`, `text-body-sm`, `text-label`, `text-caption`, `text-eyebrow` (with `font-mono uppercase`). Each sets size, line-height, tracking and weight, so don't stack `leading-*` or `tracking-*` on them. Titles never go above weight 500; no `font-bold` on headings. `tabular-nums` on every amount, count and date.
- **Spacing:** the 4px scale, and the gap between groups is at least twice the gap inside them.
- **Elevation:** hairlines and tonal steps first. One method per surface: never a border and a shadow together. `shadow-md` is for menus and toasts only.
- **Components:** build screens from `src/components/ui`. `className` on a component is for layout only (margin, width, placement); add a variant instead of restyling one.
- **States:** every control has hover, focus-visible, active and disabled; every data view has loading, empty and error states. 44px touch targets, 48px inputs and primary buttons.
- **Motion:** name the properties (never `transition-all`), animate only transform, opacity and colour (150ms or less for colour), and wrap anything that moves in `motion-safe:` or `prefers-reduced-motion: no-preference`.
