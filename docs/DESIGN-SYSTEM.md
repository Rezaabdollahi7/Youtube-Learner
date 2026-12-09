# YouTube Learner — Design System

## 1. Reference analysis

The source files are in `docs/design-references/`.

| # | Reference | What we take | What we leave |
|---|---|---|---|
| 01 | Color palette (#0082FB, #0064E0, #F1F5F8, #1C2B33) | **The full core palette**: a bright blue primary, a deep blue for hover and pressed states, a cool grey-blue surface, and a near-black blue-grey for ink | The logo and brand mark (it belongs to a third party; we use the colours only) |
| 02 | Course workspace (sidebar + player + tabs + chapter accordion) | **Workspace layout**: a fixed sidebar, a breadcrumb header, a player with a content rail, pill tabs, a chapter list with durations, white cards with 1px hairline borders and almost no shadow, and a 14px base size | Purple accent (replaced by our blue) |
| 03 | Marketing landing (blue hero, stat row, bento cards) | **Hero input pattern**: a large pill input with an embedded dark CTA, check-marked reassurance lines under the input, the stat row with hairline dividers, the small pill "eyebrow" badge with a dot, and tinted icon tiles | Clouds, 3D renders, heavy gradients (the brief forbids them) |
| 04 | AI input app (calm card, quick actions, stepper) | **The AI composition surface**: a large soft textarea card, a circular send button, a quick-action list on the side, a numbered horizontal stepper (used for processing status), and a status chip with a dot | Frosted glass (only a hint is allowed, on the sticky header) |

**Shared visual language**: light, airy, cool neutrals. One saturated accent (blue). Generous whitespace. Cards are separated by hairline borders, not shadows. Radii are 12–16px for cards and full pills for chips, tabs and the hero input. Icons are small 1.5px line icons (Lucide fits). Typography is confident and tight in headings and quiet in body text.

## 2. Tokens

Tokens have three layers: **primitive → semantic → component**. They are implemented as CSS variables in `src/app/globals.css` and mapped into Tailwind (`theme.extend`). Components use only semantic tokens.

### 2.1 Colour — primitives

```
blue-50  #EBF5FF   blue-100 #D6EAFF   blue-200 #ADD5FF   blue-300 #70B7FD
blue-500 #0082FB   ← ref primary
blue-600 #0064E0   ← ref deep
blue-700 #0052B8   blue-900 #0A2A5C

ink-900  #1C2B33   ← ref ink        ink-700 #344854   ink-500 #5B6F7B
ink-400  #8395A0   ink-300 #B4C1C9  ink-200 #D9E1E6   ink-100 #E8EDF1
ink-50   #F1F5F8   ← ref surface    white   #FFFFFF

green-600 #14965A  green-50 #E8F7EF
amber-500 #F5B400  amber-50 #FFF6DB   (warm highlight, as in ref 03's yellow chips)
red-600   #D93A3A  red-50   #FDECEC
```

### 2.2 Colour — semantic

| Token | Value | Use |
|---|---|---|
| `--bg` | ink-50 | app canvas |
| `--surface` | white | cards, sidebar, inputs |
| `--surface-muted` | #F7F9FB | nested panels, table zebra, tab track |
| `--border` | ink-100 | hairline card and input borders |
| `--border-strong` | ink-200 | input hover, dividers in dense lists |
| `--text` | ink-900 | headings and body |
| `--text-muted` | ink-500 | secondary text (AA on white: 5.0:1) |
| `--text-subtle` | ink-400 | placeholders and meta only (large or decorative) |
| `--primary` | blue-500 | primary CTAs, links, active tab, focus ring |
| `--primary-hover` | blue-600 | hover and pressed |
| `--primary-soft` | blue-50 | active nav item, selected chips, timestamp chips |
| `--on-primary` | white | text on primary |
| `--accent` | amber-500 | rare highlight: "new word", the current chapter marker |
| `--success` / `--warning` / `--danger` | green-600 / amber-500 / red-600 | statuses |
| `--focus` | 0 0 0 3px rgb(0 130 251 / .28) | focus ring |

Contrast check: blue-500 on white is 3.9:1, so it is used only for ≥ 16px/600 text, icons and button fills with white text at ≥ 14px/600. Body links use **blue-600** (5.3:1).

Dark mode is **not in the MVP**, but because every colour goes through semantic variables, adding it later means writing one block of variables.

### 2.3 Typography

**Fonts (local, `public/fonts/`), loaded via `next/font/local`:**

| Family | Role | Weights shipped |
|---|---|---|
| **Peyda** | UI and body text for Persian *and* English (it includes Latin A–Z/a–z and Persian digits) | 300 Light, 400 Regular, 500 Medium, 600 SemiBold, 700 Bold, 800 ExtraBold, 900 Black |
| **Rokh** | Display: page titles, hero headline, big numbers | 400 Normal, 500 Medium, 600 SemiBold, 700 Bold, 800 ExtraBold |

> Note: the internal name tables of the Rokh files label weights inconsistently (e.g. `Rokh-Normal.woff2` says "Light Bold"). We map weights **by file name** and verify them visually.
> English transcript text uses Peyda's Latin glyphs, which keeps a single voice. `font-feature-settings` is left at its defaults. For code or timestamps we use `font-variant-numeric: tabular-nums` and Peyda's Latin digits.

**Scale.** Persian needs about 10% more line height than Latin because of tall ascenders and dots:

| Token | Size / line | Weight | Family | Use |
|---|---|---|---|---|
| `display` | 40 / 52 (mobile 30/40) | 800 | Rokh | dashboard hero |
| `h1` | 28 / 40 | 700 | Rokh | page title |
| `h2` | 22 / 34 | 700 | Peyda | section title |
| `h3` | 18 / 28 | 600 | Peyda | card title, chapter title |
| `body-lg` | 16 / 30 | 400 | Peyda | summary prose (reading) |
| `body` | 14 / 24 | 400 | Peyda | default UI |
| `label` | 14 / 20 | 500 | Peyda | buttons, tabs, inputs |
| `caption` | 12 / 18 | 500 | Peyda | meta, chips, timestamps |
| `en-reading` | 15 / 26 | 400 | Peyda, `dir=ltr` | transcript and English examples |

Rules: there is no letter-spacing on Persian text. Latin headings may use −0.01em. The prose measure is capped at `68ch`.

### 2.4 Spacing, 4px base

`0 · 1(4) · 2(8) · 3(12) · 4(16) · 5(20) · 6(24) · 8(32) · 10(40) · 12(48) · 16(64)`
- Card padding: 20 (mobile 16). Gap between cards: 16. Section gap: 32.
- Sidebar width is 248. The header is 64 high.

### 2.5 Radius
`sm 8` (chips inside cards, small buttons) · `md 12` (inputs, buttons, list rows) · `lg 16` (cards, player) · `xl 24` (the hero composer card) · `full` (pills, tabs, status chips, avatar, the hero input and send button)

### 2.6 Elevation
Cards are flat: `border: 1px var(--border)` with **no** shadow (ref 02).
- `shadow-sm`: `0 1px 2px rgb(28 43 51 / .06)` for buttons and inputs at rest
- `shadow-md`: `0 8px 24px -8px rgb(28 43 51 / .12)` for popovers, the composer card and the mobile bottom sheet
- `shadow-focus`: `--focus`

### 2.7 Motion
`duration-fast 120ms` (hover), `base 200ms` (tabs, accordion), `slow 320ms` (sheet). Easing is `cubic-bezier(.2,.8,.2,1)`. `prefers-reduced-motion` disables transforms. There is no decorative motion. The only "moments" are the processing stepper's active pulse and the highlight flash on the active transcript line.

### 2.8 Breakpoints
`sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1440`
- **< lg**: the sidebar collapses into a drawer and a bottom tab bar appears (داشبورد / ویدیوها / حساب). In the workspace, the player becomes sticky at the top and the chat opens as a full-height sheet from a floating button.
- **≥ lg**: sidebar + content. In the workspace, the player and tabs take about 64% and the chat rail about 36%.
- **≥ 2xl**: content max-width 1360, centred.

## 3. RTL and bidirectional text

- `<html lang="fa" dir="rtl">`. Spacing uses only Tailwind **logical** utilities (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `text-start`). `pl/pr/left/right` are banned by lint review.
- English content is wrapped in `<bdi>` or `dir="ltr"` blocks: transcript lines, vocabulary terms, example sentences, URLs, timestamps and video titles. Mixed inline terms use `<bdi>`.
- The `<Timestamp>` component always renders `dir="ltr"` with tabular numbers.
- The URL input is `dir="ltr"` with its placeholder aligned to the start.
- Directional icons (chevrons, arrows) flip with `rtl:-scale-x-100`. Play and media icons never flip.
- Persian digits come from a `toFaDigits()` helper for counts, dates and durations shown in Persian prose. Timestamps stay Latin.

## 4. Component library (`src/components/ui`)

| Component | Variants / notes |
|---|---|
| `Button` | `primary` (blue fill), `secondary` (white + border), `ghost`, `danger`, `link`. Sizes `sm 32 / md 40 / lg 48`. Supports `loading` (spinner, keeps width) and `iconOnly` |
| `Input`, `Textarea` | 40px, radius md, border → border-strong on hover → primary + focus ring. Slots for leading and trailing icons. Error state shows a red border and helper text |
| `UrlComposer` | Hero pill input (ref 03): 56px, radius full, an embedded primary button on the end side, and inline validation. The reassurance row below reads «رایگان · بدون نصب · زیرنویس انگلیسی لازم است» |
| `Card` | `Card`, `CardHeader`, `CardBody`. White, hairline border, radius lg |
| `Badge` / `Chip` | Pill caption. Tones: neutral, primary, success, warning, danger. Optional leading dot (ref 03/04) |
| `StatusBadge` | Maps `AnalysisStatus` to a tone and a Persian label |
| `ProcessingStepper` | 4 numbered steps (ref 04). The current step pulses; on failure it shows red with the reason |
| `Tabs` | Pill tabs on a `surface-muted` track (ref 02). Keyboard arrows follow RTL order. Syncs with the `?tab=` URL param |
| `Accordion` | Chapter list (ref 02): title, time range, chevron |
| `Timestamp` | Clickable LTR chip `12:34` in primary-soft. Calls `player.seekTo` through context |
| `Skeleton` | Shimmer-free pulse at 4% opacity. Prebuilt for card, list row and prose |
| `EmptyState` | Icon tile, title, one sentence and an optional CTA |
| `ErrorState` | Like `EmptyState`, in danger tone, with a retry button |
| `Avatar`, `Tooltip`, `DropdownMenu`, `Dialog`, `Sheet`, `Toast` | Radix primitives styled with tokens |
| `IconTile` | A 36px rounded-md tile with a tinted background (primary-soft / amber-50 / green-50) behind a Lucide icon (ref 03) |
| `StatRow` | Numbers with hairline separators (ref 03), used in the video overview (duration, chapters, vocabulary count, level) |

**As built (Phase 5 review).** Several entries above were not needed as shared primitives, and were not built as such: the chapter accordion lives in `workspace/timeline-tab.tsx`; tooltips are native `title` attributes (vocabulary meanings in the transcript); the mobile chat sheet is a native `<dialog>` in `workspace/workspace.tsx`; there are no toasts (errors and confirmations appear inline next to the action); the stat row is part of `workspace/workspace-header.tsx`; `ErrorState` is used by the route error boundary (`app/error.tsx`), and inline failures use `Alert`. `DropdownMenu` (user menu) and `Avatar` use Radix as planned.

Layout components (`src/components/layout`): `AppShell`, `Sidebar` (logo, nav, user menu at the bottom; ref 02/04), `TopBar` (breadcrumbs + actions), `MobileNav`, `PageHeader`.

Icons are Lucide only, at 18px in nav and 16px inline, with stroke 1.75. Every icon either has an adjacent label or an `aria-label`.

## 5. Page compositions

**Dashboard.** A greeting («سلام، نام 👋» in `h1` Rokh) sits above a centred `UrlComposer` card (ref 04 composition, radius xl). Beside it on ≥ lg is a "how it works" 3-step stepper. Below is *Recent analyses*: a responsive grid of compact video cards (16:9 thumbnail, title (LTR) and Persian title, status chip, relative date).

**Video workspace** (ref 02 as the base):
```
┌ Sidebar ┐┌ TopBar: breadcrumb · status · actions ────────────────────┐
│         ││ Title (fa) / original title (en, LTR) · level chip · stats │
│         ││ ┌ Player (16:9, radius lg) ─────────┐ ┌ AI Chat rail ────┐ │
│         ││ │                                   │ │ messages          │ │
│         ││ └───────────────────────────────────┘ │ suggested prompts │ │
│         ││ [Overview][Timeline][Vocabulary][Transcript][Notes] │ composer │ │
│         ││ tab panel                              └──────────────────┘ │
└─────────┘└───────────────────────────────────────────────────────────┘
```
In RTL the chat rail sits on the **left** (the end side), mirroring ref 02.

## 6. Do / Don't
- ✅ One accent colour; amber used sparingly; hairline borders; whitespace.
- ✅ Skeletons that match the final layout; Persian microcopy that is short and friendly.
- ❌ Gradients beyond a single faint radial wash on the dashboard canvas.
- ❌ Glassmorphism (except a light `backdrop-blur` on the sticky top bar), drop shadows on cards, more than one icon per row, and emoji as icons.
