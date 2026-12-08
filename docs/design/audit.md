# Abhyudaya UI audit: web console and Expo app (2026-12-08)

Method: a static scan of `apps/web/src` and `apps/mobile/src` (grep counts below can be re-run), contrast
maths on the token pairs, and a Playwright crawl of every navigation route for all 7 demo personas at
1,440 px and 375 px (`e2e/tests/99-design-audit.spec.ts`, a temporary crawler that is not part of the
suite). The crawl's measured results are in §6.

## 1. What is already in good shape (keep it)

- **Tokens:** the three-layer system (`tokens.css` primitives → semantic → component) is in place, with
  light, dark and outdoor themes, and Tailwind maps only semantic tokens. Raw hex values in components
  are rare (§3).
- **Shared components exist** for most of the PRD inventory: Button/IconButton, Card, StatusChip/Badge,
  Tabs, Toast with undo, fields, Dialog/Drawer/DefinitionTooltip, Skeleton/EmptyState/ErrorState/
  NoPermission, KpiTile, PercentileBar, FilterBar, DataTable, Chart (with a table toggle and CSV), and
  funnel, interval, trajectory and histogram presets.
- **Page states are widespread:** ErrorState appears in 77 feature files, Skeleton in 73 and EmptyState in 55.
- **Headings are mostly consistent:** 10 of 12 H1s use the same classes, because 51 pages share one `PageHeader`.
- **Mobile mostly uses tokens:** 24 files use the theme. Only two sizes break the 48 dp rule (§5).

The problem is **not** a missing system. The system is applied unevenly, and a few foundations sit in
the wrong place.

## 2. Structural inconsistencies

| # | Finding | Evidence | Fix (step) |
| --- | --- | --- | --- |
| S-1 | **Tables are built two ways.** 31 feature files hand-write `<table className="w-full text-sm">` and only 8 use `DataTable`. The hand-written ones have no sticky header, column chooser, density toggle, sort or skeleton. | `grep -rl "<table" features` → 31 files; header cell padding comes in at least 6 variants (`px-3 py-2`, `px-2 py-2`, `px-1 py-2`, `py-1`, `px-4 py-2` and others; `text-right` and `text-end` are mixed) | Step 3: add `DataTable` toolbar, density and virtual scroll. Step 5: migrate every list. |
| S-2 | **`PageHeader` lives in a feature folder** (`features/registry/shared.tsx`) but 51 pages import it. 9 pages don't use it at all: AthleteProfile, Squad, Station, AnalyticsRuns, Home, Settings, NotFound, DesignSystem and the dashboard (which builds its own breadcrumb + intro). | | Step 3: move it to `components/ui/PageHeader.tsx` with breadcrumbs, a context line and a single primary-action slot. |
| S-3 | **Shared helpers are also stranded in `registry/shared`:** `pick`, `useLang` and `saveBytes` are imported by dashboards and other modules. | `DashboardView.tsx` imports `../registry/shared` | Step 3: move them to `lib/`. |
| S-4 | **No chart title states its finding.** Every title is an axis label, e.g. "Stalled or declining athletes by {{level}}", "Last {{count}} periods", "Mean Facility Index by month". This breaks PRD §13.6. | `packages/i18n/locales/en.json` keys `dash.funnel.title`, `dash.trends.title`, `facilities.trend`, `profile.history.chartTitle` | Step 5: findings computed from the summary and interpolated into i18n strings. |
| S-5 | **The Chart face toggle is a ghost button** (`aria-pressed`) and only switches between chart and table. There is no "About" face; the definition and source sit in the footer. | `components/charts/Chart.tsx:66` | Step 3: segmented Chart / Table / About control. |
| S-6 | **The district home has no answer block.** It opens with breadcrumbs, a toolbar and a 4-wide KPI grid. Nothing says *where attention is needed* (the S8 question) until the reader works out the funnel plot further down. | `features/dashboards/DashboardView.tsx` | Step 5: S8, see the two directions below. |
| S-7 | **Only 9 feature files use `<Chart>`.** Other charts are pure-CSS bars or tables without a chart/table switch. | | Step 5 |

## 3. Ad-hoc values

| Kind | Count | Worst offenders |
| --- | --- | --- |
| Raw hex in TSX | 4 places outside tokens/charts | `Sidebar.tsx` `#F59E0B` (×2, active indicator and logo dot; not even a token value, since the token is amber-700 `#B45309`). `Toast.tsx` `text-[#fca5a5]`, `text-[#bfd0ff]`. `DistrictMap.tsx` `#fff`. `SkeletonOverlay.tsx` `#22d3ee`/`#facc15` (a video overlay drawn on canvas, which is acceptable but should be tokens). |
| Duplicated palette | 1 | `charts/theme.ts` `FALLBACK` repeats the 8 chart hexes and 5 neutrals from `tokens.css`. These are fallbacks only, but they will drift. |
| `rounded-[var(--radius-*)]` | 81 | Everywhere. `@theme` already defines `--radius-card` and `--radius-input`, so `rounded-card` / `rounded-input` work. This is a mechanical rename. |
| Off-scale font sizes | 7 | `text-[10px]` ×2 and `text-[11px]` (below the PRD's 12 px floor), `text-[2rem]`, `text-[2.75rem]` (KpiTile), `text-[18vw]` (demo watermark), `leading-[1.2]` |
| Off-scale radius | 5 | `rounded-[4px]` ×4, `rounded-[12px]` |
| Arbitrary widths and grids | ~25 | Mostly `max-w-[NNch]` (5 different measures: 32, 40, 60, 65, 70, 75 and 80ch) and one-off `grid-cols-[minmax…]`. Needs two named measures (prose 70ch, narrow 40ch) and named page layouts. |
| Inline `style={{}}` | 19 in 9 files | Mostly computed widths (PercentileBar, DataTable virtual rows, talent bars, GoalCard). These are legitimate *data-driven* widths and can stay, but should go through a shared `Bar` primitive. |
| Raw palette classes | 13 | `text-white`, `bg-white/10`, `bg-white/5`, `bg-black` in Sidebar, TopBar and video. These should be `rail-ink-active` / `rail-active` tokens. |

## 4. Contrast (WCAG 2.1 AA)

| Pair | Ratio | Verdict |
| --- | --- | --- |
| `ink-subtle` #64748B on `page` #F8FAFC | 4.55 | Passes by a hair |
| `ink-subtle` on `sunken` #F1F5F9 | **4.34** | **Fails** for body text. Used for metadata inside sunken table headers and toolbars. |
| `line-strong` #CBD5E1 on white (input and checkbox borders) | **1.48** | **Fails 1.4.11** (UI component boundaries need 3:1). Inputs rely on their border to be found. |
| `line` #E2E8F0 on white | 1.23 | Fine for decorative dividers only |
| Status text on soft fills (good 4.57, watch 4.58, serious 4.52, critical 5.30) | ≈4.5 | Pass by a hair. Any lighter fill or 12 px weight-400 text fails. Chips must stay at 600 weight. |
| `chart-4` yellow #F2A600 / `chart-3` aqua #00B894 on white | **2.05 / 2.54** | **Fail 1.4.11** for marks that carry meaning. Needs direct labels in `ink` or a 1 px darker outline. Never use these for text. |
| Dark: `ink-subtle` on surface 5.41, `action-ink` on `action` 7.89 | | Pass |
| Outdoor: `ink-subtle` on white 10.35 | | Pass. But outdoor overrides only 7 tokens, so status, chart and rail colours fall back to light values. |

Proposed refinements, all checked against the same maths: `ink-subtle` → slate-600 #475569 on
sunken surfaces; a new `--line-input` at slate-500 #64748B (4.76:1) for form-control borders; a 1 px
`--surface` halo plus `ink` direct labels on yellow and aqua chart marks.

## 5. Mobile (Expo)

- `components/ui.tsx` `chip` has `minHeight: 40` and `components/sync.tsx` has a banner `minHeight: 40`.
  Both fall below the 48 dp target (PRD §13.1 rule 5).
- Numeric keypads are declared in 5 screens. Wellness and attendance-reason inputs should be checked.
- Tokens are mirrored in `theme/tokens.ts` with a sync test. Outdoor mode exists. The type scale is
  respected, with only one raw `fontSize: 18`.

## 6. Crawl results (1,440 px and 375 px, all personas)

_Filled in from the crawl below._
