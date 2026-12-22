<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI rules

NimBill's UI follows the 71UI design system that Squadout uses (its type scale, spacing, radius and states), with NimBill's own look: black and white, Geist, no accent colour and no red. The two products share how screens are built, not how they look.

- **Tokens live in `src/app/globals.css`.** Colours: `ink` (#000, text, filled buttons, focus ring), `ink-soft` (filled hover), `paper`, `subtle` (tonal wells), `muted` (secondary text, 5.74:1), `line` (hairlines), `edge` (control borders, 3.45:1). Never a raw hex or an arbitrary colour in a screen. Errors are inverted (white on black); warnings are dashed; status always carries a word.
- **Radius (Friendly):** buttons, badges, segmented controls and tabs are pills (`rounded-full`), inputs `rounded-lg` (12px), cards `rounded-2xl` (24px), large blocks `rounded-3xl` (32px), inner wells and menus `rounded-xl` (16px). Inner radius = outer radius − padding.
- **Type:** `text-display-lg`, `text-display-md`, `text-headline` (page titles), `text-title-lg`, `text-title`, `text-title-sm`, `text-body-lg`, `text-body`, `text-body-sm`, `text-label`, `text-caption`, `text-eyebrow` (with `font-mono uppercase`). Each sets size, line-height, tracking and weight, so don't stack `leading-*` or `tracking-*` on them. Titles never go above weight 500; no `font-bold` on headings. `tabular-nums` on every amount, count and date.
- **Spacing:** the 4px scale, and the gap between groups is at least twice the gap inside them.
- **Elevation:** hairlines and tonal steps first. One method per surface: never a border and a shadow together. `shadow-md` is for menus and toasts only.
- **Components:** build screens from `src/components/ui`. `className` on a component is for layout only (margin, width, placement); add a variant instead of restyling one.
- **States:** every control has hover, focus-visible, active and disabled; every data view has loading, empty and error states. 44px touch targets, 48px inputs and primary buttons.
- **Motion:** name the properties (never `transition-all`), animate only transform, opacity and colour (150ms or less for colour), and wrap anything that moves in `motion-safe:` or `prefers-reduced-motion: no-preference`.
