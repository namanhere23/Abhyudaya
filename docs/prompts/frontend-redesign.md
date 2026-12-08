# Prompt: Abhyudaya frontend redesign

Paste everything below the line into a fresh agent session at the repo root. Run the bug-hunt prompt
(`docs/prompts/frontend-bug-hunt.md`) first if you can: a redesign on top of broken controls hides bugs.

---

You are a senior product designer and front-end engineer. Redesign the Abhyudaya web console
(`apps/web`) and bring the Expo app (`apps/mobile`) into the same visual language, so that the whole
product reads as **one calm, trustworthy, data-dense government tool**, not a set of pages built one at
a time. Read `AGENTS.md` and PRD §13 (`docs/PRD.md`, sections 13.1 to 13.8) first. They are the brief;
this prompt only sharpens them.

## 1. Who it is for and the feel we want

- **Users:** a coach on a phone at 06:15 on a dusty ground, an institution head on a laptop, district
  and Directorate officials reviewing dashboards, MIS admins, athletes and guardians. Bilingual
  (Hindi-first), often low-end Android and patchy networks.
- **Feel:** a serious public-sector analytics console. It should be quiet, legible and precise, with
  one accent colour, flat surfaces and status colours used only for status. Think "UK public health
  data dashboard meets a well-made sports-science AMS", not "startup landing page". No gradients, glass,
  decorative charts or illustration-heavy empty states (PRD §13.1 rule 6).

## 2. Reference designs to study (open them; take patterns, not branding)

Use them to fix specific problems, and don't copy any one of them wholesale:

| Reference | Take from it |
| --- | --- |
| **UX4G Design System 3.0** (ux4g.gov.in): Government of India | The baseline for a UP government product: WCAG 2.1 AA, 4.5:1 contrast, a keyboard path for every component, accessibility widget conventions, Indian-government content tone. Align with it where it doesn't conflict with the PRD |
| **GOV.UK Design System** (design-system.service.gov.uk) | Whole-task patterns: question pages, error summary at the top plus inline errors, "check your answers", plain-language buttons. Use it for registration, consent, grievance and data-request flows |
| **UKHSA data dashboard** (ukhsa-dashboard.data.gov.uk) | Public-data dashboard done accessibly: headline number plus trend plus "table view" for every chart, and a plain explanation first. Use it for the district and state home screens (S8) and reports |
| **IBM Carbon** (carbondesignsystem.com): data table, data visualisation and dashboard guidance | Dense enterprise tables: toolbar, batch actions, column chooser, sticky header, compact/regular density, expandable rows, skeleton tables. Use it for every list page and the data-quality workbench (S12) |
| **GitHub Primer** (primer.style) | Calm neutral palette, how to use a single accent, underline nav and segmented controls, and blank-slate (empty state) patterns |
| **Kitman Labs iP / Teamworks AMS (Smartabase)**: public marketing screenshots only | Domain conventions for athlete profiles: status-first header, availability and wellness at a glance, return-to-play timeline. Use for the athlete profile (S5) and coach Today (S1) |
| **Our World in Data** grapher | Chart craft: titles that state the finding, direct labels instead of legends, chart/table/source tabs, download. This matches PRD §13.6 |
| **Linear** | Interaction polish: keyboard command palette (we have `GlobalSearch`), fast list → detail transitions, restrained motion |

Write a short `docs/design/references.md` with one or two screenshots or notes per reference and the
exact pattern you adopted, so later agents keep the language consistent.

## 3. Constraints you must keep

- **Tokens:** keep the three-layer token system in `apps/web/src/styles/tokens.css` (primitives →
  semantic → component) and the Tailwind `@theme inline` mapping in `app.css`. Components use semantic
  tokens only, never raw hex values. Mobile mirrors the same values in `apps/mobile/src/theme/tokens.ts`;
  keep the two in sync and keep `tokens.test.ts` passing.
- **PRD visual spec (§13.5):** Noto Sans + Noto Sans Devanagari; type scale 12/14/16/18/20/24/30; 4 px
  spacing grid; radius 8 cards / 6 inputs / full chips; 1 px borders, shadows only on dialogs and
  popovers; Lucide icons at 20/24 px, always labelled in navigation; 150–250 ms ease-out motion that
  respects reduced motion; light default, a tuned dark theme, and an outdoor high-contrast mode on mobile.
  You may refine values (e.g. a better navy, more contrast in dark mode) but say why, and check contrast.
- **Charts:** ECharts with the fixed eight-hue categorical palette; follow §13.6 (finding-as-title,
  percentile bars not radar, intervals for uncertainty, funnel plots not league tables, table view and
  export on every chart). Build one shared ECharts theme instead of styling each chart.
- **No hardcoding, i18n, a11y:** all copy in `packages/i18n` in English *and* Hindi; nothing
  business-related in components; WCAG 2.1 AA; every interactive element keyboard-reachable with a
  visible focus ring.
- **Don't break behaviour.** This is a visual and interaction redesign. Keep routes, permissions, API
  calls and test IDs/accessible names that `e2e/tests/*.spec.ts` rely on (or update the tests in the
  same commit, with a reason).

## 4. What to deliver, in this order

1. **Audit (no code yet).** Screenshot every route at 1440 px and 375 px, as each demo persona (see
   `e2e/tests/helpers.ts` → `signInAs`). List the inconsistencies: one-off spacing, ad-hoc colours,
   buttons in five styles, tables built three ways, headings at random sizes, cards without a
   pattern. Grep for raw hex, arbitrary Tailwind values (`[13px]`, `#…`) and inline styles. Save the
   result as `docs/design/audit.md`.
2. **Design language spec**, `docs/design/abhyudaya-ui.md`: page anatomy (page header with title, one-line
   context, primary action on the right, filters underneath), the grid, density rules, the component
   inventory from PRD §13.5 with each component's variants and states (default, hover, focus, active,
   disabled, loading, error), and do/don't examples. Keep it short and concrete.
3. **Foundation.** Update tokens and the shared components in `apps/web/src/components/ui`
   (`Button`, `Card`, `StatusChip`, `Tabs`, `Toast`, `fields`, `overlays`, `states`, `misc`) and
   `components/data` and `components/charts` to the spec. Add what's missing from the PRD inventory:
   `PageHeader`, `KpiTile`, `FilterBar`, `PercentileBar`, `DefinitionTooltip`, `EmptyState`, `Skeleton`,
   and a `DataTable` with sticky header, column chooser, density toggle and virtual scroll. Make
   `/design-system` (`DesignSystemPage.tsx`) a living catalogue showing every component in every state,
   in both languages and both themes.
4. **Shell.** `AppShell`, `Sidebar`, `TopBar`, `BottomNav`, `GlobalSearch`, `StatusBanners`: a clear
   scope switcher, collapsible labelled sidebar, phone bottom nav with the primary actions in the lower
   40% of the screen, and an offline/sync banner that never covers content.
5. **Key screens**, PRD §13.3 S1–S12, starting with the ones demos show: District/State home (S8),
   Athlete profile (S5), Alerts inbox and case (S6), Coach Today (S1), Institution home (S7), Talent
   watchlist (S9). Migrate each page onto the shared components; delete the page-local styling it
   replaces.
6. **Mobile.** Apply the same tokens, type and status language to `apps/mobile` screens, with outdoor
   high-contrast mode, 48 dp targets and numeric keypads.

Before you start step 3, show me the audit and two contrasting visual directions for **one** screen
(the District home, S8), for example "Carbon-dense" and "GOV.UK-airy", as static mock-ups on
`/design-system` or screenshots. Wait for me to pick one before rolling it out.

## 5. Quality bar and verification

- Every redesigned page: no horizontal overflow at 375 px, no clipped or covered controls, touch
  targets ≥ 44 px on phone/tablet, contrast AA in light and dark, Hindi strings fit without truncation,
  loading/empty/error/no-permission states from PRD §13.4 all present.
- Add Playwright visual snapshots (`toHaveScreenshot`) for the key screens at desktop, tablet and phone,
  and an axe check (`@axe-core/playwright`) with zero serious/critical violations. Extend
  `e2e/tests/10-responsive.spec.ts` and `11-accessibility.spec.ts` rather than starting new suites.
- Component tests for every new shared component (Testing Library), including keyboard behaviour.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e` all green. Record progress in
  `IMPLEMENTATION_PROGRESS.md`.
- Commit per step with Conventional Commits, e.g. `feat(web): add shared PageHeader and KpiTile`,
  `refactor(web): move athlete profile onto Abhyudaya UI components`.

Taste checks before calling any screen done: can a district officer answer the screen's one question
(§13.3) in five seconds? Does every number show its comparison? Is the accent colour used for actions
only? Would it look right with the DEMO watermark, in Hindi, on a phone in sunlight?
