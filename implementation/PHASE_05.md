# Phase 05 — Web shell and Khel UI design system

**Priority:** P0 · **Depends on:** P04 · **Parallel with:** P06
**Owned paths:** `apps/web/src/{app,components,lib,styles}/**`, `apps/web/*.config.*`

## Objective and scope
Create a polished, production-grade web console foundation: the Khel UI design system (PRD §13.5),
reusable data and chart components, the role-aware app shell, authentication screens, Hindi/English, PWA
offline support and demo mode.

## Features implemented
* Tokens as CSS variables in three layers (primitive → semantic → component), light and dark themes; Noto
  Sans + Noto Sans Devanagari; 4 px spacing; radius 8/6/full; status colours reserved for status.
* Components: Button, IconButton, Input, Select, Combobox, Checkbox, Switch, Textarea, Card, StatusChip,
  Badge, Tabs, Dialog, Drawer, Popover, Tooltip, DefinitionTooltip ("How was this calculated?"), Toast with
  undo, Skeleton, EmptyState, ErrorState, NoPermission, Breadcrumbs, Avatar, ProgressRing, Stat/KPI tile,
  PercentileBar, DataTable (TanStack: sort, filters, column chooser, sticky header, virtual rows),
  FilterBar (URL-synced filters).
* Charts: `<Chart>` ECharts wrapper with title-as-finding, legend + direct labels, "View as table" toggle,
  export; presets: trajectory with expected band, metric history, bar/stacked bar, funnel plot, interval
  (caterpillar) plot, distribution histogram, sparkline.
* App shell: collapsible left navigation filtered by role capabilities, top bar with global search (name or
  ID in either script), scope switcher, language toggle, notification bell, profile menu, offline/sync banner,
  mobile bottom navigation under 768 px.
* Auth: OTP sign-in and password+OTP sign-in screens; route guards; session expiry keeps unsaved input.
* PWA: manifest, service worker (app shell cache), IndexedDB write queue replayed on reconnect.
* Demo: "DEMO" watermark, persona switcher (coach, institution head, district officer, Directorate,
  athlete, guardian), presenter mode toggle.

## Detailed tasks
See IMPLEMENTATION_PLAN P05-T01…T10.

## Files and modules involved
`apps/web/src/styles/tokens.css`, `apps/web/src/components/{ui,data,charts,layout}/`,
`apps/web/src/app/{router.tsx,shell/,auth/}`, `apps/web/src/lib/{api.ts,i18n.ts,offline-queue.ts}`.

## Expected outcomes
A navigable, themed, bilingual console skeleton in which feature phases only add pages.

## Tests
* **Component:** StatusChip renders icon+label per status; PercentileBar position and accessible label;
  DataTable sorting/filtering/column chooser; Chart "View as table" renders rows; FilterBar writes URL params;
  Toast undo callback.
* **Integration:** route guard redirects anonymous users; nav hides items without capability; language
  toggle switches strings and persists.
* **Offline:** IndexedDB queue stores writes offline and flushes in order when online (fake-indexeddb).
* **Responsive (Playwright, P20 regression):** shell at 375, 768, 1280 px.

## Acceptance criteria
* Lighthouse-style checks: no text under 12 px, focus visible, colour contrast AA for tokens.
* Every chart has a working table view.

## Completion checklist
- [x] T01 setup/tokens  - [x] T02 base components  - [x] T03 data components  - [x] T04 charts
- [x] T05 shell  - [x] T06 auth  - [x] T07 i18n/fonts  - [x] T08 PWA/queue  - [x] T09 demo mode
- [x] T10 tests green (Playwright responsive suite deferred to P20, see below)
- [x] Signed-in console visual refresh (08-12-2026). All seven demo roles use the approved light and dark shell. Home and standalone Dashboard use the overview header. Coach Home reads the existing daily schedule and attendance, and shares form, chart and table styles with the other workspaces. See the [implementation review](../docs/design/console-visual-polish-plan.md).
- [x] Public landing page (08-12-2026). The final Rise scene blends into dawn during scrolling. The static poster uses the same transition for reduced motion.
- [x] Sign-in sunrise (08-12-2026). The illustration follows the brand panel's width, with a soft horizon and track lines that fade before the form. Long persona titles fit the single-column phone layout.
- [x] Landing district chapter (08-12-2026). Animated and static illustrations form an unlabeled Uttar Pradesh silhouette with one cluster per district headquarters. The district chapter link opens the map directly on desktop and phone.

## Known issues and next steps
* Choropleth uses a district tile-grid map (geometry-free) until official boundaries are licensed **[C]**.
* Responsive checks at 375 / 768 / 1280 px were done by hand in Chrome (Playwright against the real API on
  demo data: no horizontal overflow, no console errors). The automated Playwright suite is P20 work.
* Pages for later modules register in `app/routes.tsx` and `app/entity-links.ts`; until then global search
  lists athletes and coaches (scope-filtered, either script, by ID) without links.
* Notifications bell shows the empty state until the notifications module (P13).
* Tokens are kept in localStorage (short-lived access token, rotating refresh token). Moving the refresh
  token to an httpOnly cookie is a P20 hardening item.
* First load is about 215 KB gzipped, of which Zod (via `@khel/core` schemas) is a large part; charts load
  only with the pages that use them. Performance budget review in P20.
* Demo persona list shows one person per role (first by title); a curated "featured personas" list belongs
  with the demo script (P20).
* Found and fixed while checking in the browser: CORS allowed only GET/HEAD/POST, so every browser PUT,
  PATCH and DELETE failed (inject tests skip CORS; a preflight test now covers it); the settings history
  did not refresh after a save; offline errors promised a later send for writes that are not queued.
