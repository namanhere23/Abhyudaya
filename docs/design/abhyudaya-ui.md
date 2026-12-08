# Abhyudaya UI: design language

The brief is PRD §13. This file makes it concrete for engineers. Patterns and their sources are listed
in [references.md](references.md), and the current gaps are in [audit.md](audit.md).

The signed-in console follows the approved [Coach Home preview](directions/coach-home/index.html).
Home and Dashboard use a prominent overview header. Data entry, registry and record pages keep compact headings.

## 1. Principles in one line each

1. **One screen, one question.** The page header states the place, and the first block answers the question.
2. **Status, then evidence, then data.** Status chip and reason first, then the chart, then the table.
3. **No bare numbers.** Every number shows its comparison (previous period, norm or target) and links to its definition.
4. **One accent.** Navy means "you can act here" or "you are here". Status colours mean status. Nothing else is coloured.
5. **Flat.** 1 px borders, no shadows except on dialogs, popovers and toasts. No gradients, glass or decorative illustration.

## 2. Page anatomy

```
┌ Breadcrumbs (scope path, each level a link) ─────────────────────────────────────┐
│ H1 title (place or record name)                         [secondary] [Primary]   │
│ One line of context: count · data as of DD-MM-YYYY · compared with <period>     │
├ FilterBar: period · scope · filters · (Save view) ───────────────────────────────┤
│ Answer block: KPI row, or the status header on a record page                    │
│ Evidence: charts whose titles state the finding (Chart | Table | About)         │
│ Data: DataTable with toolbar                                                    │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Use one H1 per page. Use the compact `PageHeader` for forms and records so the first field or record stays in view.
  On Home and standalone Dashboard, use the overview variant with an indigo background, a condensed title and
  optional role and scope. The track lanes fit beside the text on wide screens and disappear on phones and in
  forced colors. Embedded dashboards start with their content.
- **Section titles** (H2) use `text-base`/600 inside cards and `text-xl`/600 for free-standing sections.
  H3 uses `text-sm`/600. No other heading sizes are allowed.
- **Card** = `Card` + `CardHeader` (title, optional one-line description, actions on the right) + `CardBody`
  or a flush `DataTable`. A card never nests inside another card.

## 3. Grid and spacing

- 4 px base. Only these steps are allowed: 4, 8, 12, 16, 24, 32, 48 (`1, 2, 3, 4, 6, 8, 12` in Tailwind).
- Web: dashboard content is at most 1,280 px wide on a 12-column grid with 16 px gutters (24 px at ≥1280).
  Common splits are 12, 8+4, 7+5 and 6+6.
- Phone: one column with 16 px side margins and 12 px gaps between cards. A KPI row becomes a 2-up grid.
- Page padding: 16 px on phones, 24 px on tablets, and 24–32 px on desktops.

## 4. Density

| Context | Row height | Text | Notes |
| --- | --- | --- | --- |
| Web data tables | 36 px compact (default), 48 px regular | 14 / 12 header | Toggle saved per user |
| Mobile lists, rosters | 48 px minimum | 16 | 48 dp targets, 8 px apart |
| Forms | 40 px inputs on the web, 48 px on touch | 16 inputs on phones (prevents iOS zoom) | |

## 5. Colour use

| Token | Use for | Never use for |
| --- | --- | --- |
| `action` | Primary buttons, links, current nav, focus, selected segment | Series colours, headings, decoration |
| `ink` / `ink-muted` / `ink-subtle` | Body text / secondary text / metadata only on `surface` or `page` | `ink-subtle` on `sunken` (fails at 4.3:1) |
| `good` `watch` `serious` `critical` + `-soft` | StatusChip, status-mix bars, alert severity, delta arrows | Chart series, buttons, branding |
| `insight` (amber) | The DEMO mark, the active nav indicator, the "new" dot | Anything else |
| `chart-1..8` | Chart series in fixed order | Status |

## 6. Component inventory: variants and states

Every interactive component has these states: **default, hover, focus-visible (2 px `focus` ring, 2 px
offset), active, disabled (50% opacity, `not-allowed` cursor, still readable), loading (spinner and
`aria-busy`, width kept), error (`danger` border, message below linked by `aria-describedby`)**.

| Component | Variants | Notes |
| --- | --- | --- |
| Button | primary, secondary, ghost, danger × sm 32 / md 40 / lg 48 | One primary per view. The label is a verb. Icon on the left at 16 px. |
| IconButton | ghost, secondary | `label` required. Touch size ≥ 44 px on coarse pointers. |
| Field + Input/Select/Textarea | default, error, disabled, read-only | Label above, hint below. The error states the acceptable range. |
| Checkbox, Radio, Switch | | Hit area ≥ 44 px, including the label |
| StatusChip | on-track, watch, stalled, declining, insufficient | Always icon + label, using PRD §13.7 wording |
| Badge | neutral, info | Counts and tags. Never status. |
| Tabs | underline (sections), segmented (view switch) | Arrow-key navigation (Radix) |
| Card / CardHeader / CardBody | flush body for tables | |
| **PageHeader** *(promote from `features/registry/shared.tsx`)* | with breadcrumbs, with actions | |
| KpiTile | default, loading, no-previous | Value, unit, delta with arrow and tone, comparison text and definition |
| PercentileBar | with band, without band | 0–100 axis with the norm band and a numeric label |
| FilterBar | | URL-synced, with a clear-all button and a count of active filters |
| DataTable | compact/regular, selectable, expandable | Toolbar (filter, column chooser, density, export), sticky header, virtual scroll over 200 rows, skeleton rows |
| Chart | Chart / Table / About | The title states the finding. Download as CSV and PNG. Data-as-of date in the footer. |
| DefinitionTooltip | | Popover on click or Enter, not hover-only |
| EmptyState, ErrorState, NoPermission, InsufficientData | | Why it is empty and the next action, the error ID and retry, and the role that has access |
| Skeleton | text, tile, table, chart | Appears within 200 ms and matches the final layout |
| Dialog, Drawer, Toast (with undo) | | Only these cast shadows. Toast undo lasts 10 s. |
| Breadcrumbs, LanguageToggle, ScopeSwitcher, GlobalSearch | | |

## 7. Charts

One ECharts theme is built from `readChartPalette()`. Gridlines use `chart-grid`, axes use `chart-axis`
and type is set at 12 px with tabular figures. Titles state the finding and live in i18n with
interpolated numbers. Lines and highlighted points get direct labels, and a legend appears only when
there are more than three series. Rates are always shown with intervals or funnel limits. Every chart
has a Table face and an About face.

## 8. Motion

150 ms for hover and colour, 220 ms ease-out for panels and dialogs. Nothing animates on load except
skeleton shimmer, and `prefers-reduced-motion` turns that off.

## 9. Do and don't

| Do | Don't |
| --- | --- |
| `rounded-card`, `rounded-input` (theme tokens) | `rounded-[var(--radius-card)]`, `rounded-[12px]` |
| `text-3xl` and the `.scoreboard` class for KPI numerals | `text-[2.75rem]`, `text-[11px]`, `text-[10px]` |
| `DataTable` with column meta `numeric` | Hand-written `<table className="w-full text-sm">` |
| `<StatusChip status="stalled" />` | Orange text to mean "bad" |
| "Only Sample Stadium B is above the expected range" | "Stalled rate by institution" |
| `bg-insight` for the active-nav indicator | `before:bg-[#F59E0B]` |

## 10. Identity (2026-12-08)

The console keeps every rule above; identity lives in a few small, fixed places.

| Element | Rule |
| --- | --- |
| **Mark** (`components/brand/BrandMark.tsx`) | A sun rising over two track lanes ("Abhyudaya" means rise). Lanes take `currentColor`; the sun is always `--brand-saffron`. `BrandLockup` adds the name in the reading language with the other script beneath it (`app.nameAlt`). |
| **Tricolour hairline** (`.tricolour-rule`) | A landing-page detail beside eyebrows and above the footer. |
| **Console surfaces** | Warm paper in light mode and charcoal in dark mode. Use the semantic tokens for surfaces, text, inputs and chart labels so menus and dialogs follow the same theme. The toolbar switches light and dark. Outdoor mode is in the profile menu. |
| **Rail** | Deep navy with a saffron marker on the current item, a slim scrollbar and a separate keyboard focus ring. |
| **Radius** | 12 px cards, 8 px inputs and buttons. |
| **Display type** | Use bold condensed Noto for the landing page, sign-in panel and console overview title. Give Hindi headings room for matras and retain natural tracking. |
| **Motion** | `.page-enter` (8 px rise, 420 ms) on route change; `.skeleton` shimmer; `.lift` for hoverable surfaces. All off under reduced motion. |

### The landing page (`/welcome`, `features/landing`)

Public, outside the console theme. Anonymous visitors to `/` arrive here. One WebGL draw call
(`RiseScene.tsx`, React Three Fiber) morphs one particle field through five formations as the page
scrolls (GSAP ScrollTrigger): **track → 75 districts → rising curve → talent pathway → 24-ray sun**.
All copy is DOM text in i18n (`landing.*`); the canvas is decorative and `aria-hidden`.

- **Tiers** (`capability.ts`): `full` 16k particles; `lite` (phones, ≤4 cores or ≤4 GB) 6.5k at pixel
  ratio 1; `static` (reduced motion, no WebGL, data saver) an SVG poster and no animation.
- The 3D chunk loads lazily, only for `full`/`lite`, and is excluded from the PWA precache.
- Page rhythm: night (story) → dawn gradient → day (platform, roles, the name over a jaali lattice) →
  dusk (principles, call to action, footer).
