# Abhyudaya web console visual polish plan

**Goal.** Give the signed-in console a recognizable sports editorial style. Start with a compact night-indigo header on Home, familiar Noto typography and warm chalk surfaces. Let the page title lead on Home, the measurements lead on Dashboard, and the primary action lead on forms.

**Scope.** This is a presentation pass on existing web screens. Routes, permissions, navigation order, copy meaning, data, calculations and submission behavior stay as they are. The public welcome page, native mobile app and new product features are outside this pass. Use the [design language](abhyudaya-ui.md) and [existing web delivery plan](../WEB_UI_IMPLEMENTATION_PLAN.md) as the baseline.

## Implementation review

The [approved sample](directions/coach-home/index.html) uses illustrative session data. The implemented Coach Home uses the signed-in coach’s timetable, squads, recorded minutes and attendance. A logged session replaces its matching timetable slot. The enrolment count sums the squad rosters.

The Coach and District sports officer demo accounts were used to compare Home at 1440, 768 and 375 px and to review the registry, Competition coach, video capture and standalone Dashboard. The slim rail, grouped dashboard figures and adjacent video actions address the original visual issues. The screenshots from this checkout are under `.data/console-rollout/before` and `.data/console-rollout/after`. The earlier screenshots include the sidebar work already in progress.

The Hindi phone view keeps the schedule and its action visible. At 200% text size, the Hindi overview wraps within the viewport. The toolbar theme switch works with the keyboard and persists after navigation. Outdoor mode persists after reload. Forced colors hide the decorative lanes and keep the last rail link reachable. The [progress log](../../IMPLEMENTATION_PROGRESS.md) records the regression results.

## 1. Establish the comparison

- Capture the same demo persona, route, viewport, language, theme and data state before and after each change. Start with coach Home and athlete video capture, then district officer Home and Dashboard. Add the athlete registry list for a dense table and Competition coach for a text-heavy screen.
- Inventory what already works. The sidebar already has a saffron active marker, the dashboard uses condensed score numerals, numeric table columns support end alignment, and the video picker has a styled native button. Include the current local sidebar scrollbar edit in the comparison.
- Record the specific visual issue in each baseline screenshot, such as an isolated Cancel action or four adjacent KPI tiles each drawing a full border. Use those observations to choose which instances to change.

## 2. Pilot the identity on Home

- Start in `apps/web/src/app/pages/HomePage.tsx` and `apps/web/src/components/layout/PageHeader.tsx`. Add an opt-in overview treatment that accommodates the existing role, greeting and scope. Keep one H1. Use the current Noto families, a bold title around 32–40 px on desktop and 24–28 px on phones, and natural line height for Hindi.
- Use a night-indigo surface with light text. Put a faint, static track-lane detail at the far edge on wide screens. Keep it outside the text area and omit it on narrow screens and in forced colors. Use the existing saffron brand token sparingly. Keep the action, status and chart palettes distinct.
- Compare the pilot against the baseline before extending it to the standalone `features/dashboards/DashboardPage.tsx`. Apply the treatment at the page level so an embedded dashboard never creates a second banner. Document the two-route exception to the console heading rules in `docs/design/abhyudaya-ui.md` when implementing it.

**Acceptance.** On a 375 × 812 phone, the first item of working content is visible below the header at default zoom. At 200% zoom, the title, role and scope wrap without clipping. English and Hindi both have a clear first heading.

## 3. Refine the rail and dashboard surfaces

- In `apps/web/src/app/shell/Sidebar.tsx`, adjust inactive text and group spacing only where the baseline shows crowding. Reuse the current active marker, brighter icon and slim native scrollbar. Check the longest role menu expanded and collapsed. Keyboard focus must be distinguishable from selection.
- In `features/dashboards/KpiGrid.tsx` and `components/data/KpiTile.tsx`, pilot a single KPI group with shared dividers. Preserve the two-column phone layout, unit, comparison, trend and definition for each value. Apply the grouped treatment only where tiles share context.
- Review `features/dashboards/Sections.tsx` for doubled borders around tables and charts. Give each related section one outer boundary or a heading and whitespace. Use the existing spacing scale and theme tokens in `styles/tokens.css` and `styles/app.css`.

**Acceptance.** A reader can associate each value with its label and comparison in both themes and in outdoor mode. The sidebar scrolls to its last link using a keyboard or wheel. Mobile navigation and dashboard drill-downs remain usable.

## 4. Align forms and secondary screens

- Start with the video form from the reported example. `features/video/CaptureForm.tsx` owns **Choose file** and **Open video**. `features/video/AthleteVideosTab.tsx` owns **Cancel**. Pass the existing cancellation handler into the form and place the two actions in one wrapping row. Keep Cancel a non-submit button.
- Match desktop input and action heights to the existing 40 px medium control. Allow taller touch targets, wrapped messages and long filenames. Keep the filename, required label, focus indicator and validation feedback visible. Use the existing variants in `components/ui/Button.tsx` and `components/ui/fields.tsx`.
- Apply the same spacing and action hierarchy to the athlete registration form where needed. Use the compact shared header for Competition coach in `features/strategy/CompetitionChat.tsx`, retaining its existing scenario link and room for the message composer on phones.

**Acceptance.** A keyboard user can select a video, read the filename and either open or cancel. Cancel sends no capture request. Form errors stay associated with their fields. Long Hindi labels wrap without pushing actions off-screen.

## 5. Tune charts and tables, then verify the rollout

- In `components/charts/theme.ts` and `components/charts/presets.ts`, soften redundant gridlines and emphasize the primary series on the dashboard trend. Inspect the existing end labels before changing them. Reserve room for direct labels on wide plots and use the existing legend or table view if labels collide on phones. Preserve units, ranges, confidence bands and reference lines.
- In `features/dashboards/Sections.tsx` and the athlete registry list, mark applicable measurement and count columns with the existing `meta.numeric` option from `components/data/DataTable.tsx`. Keep IDs and names aligned as text. Scrolling a wide table must leave the page itself within the viewport.
- Compare screenshots at 375, 768 and 1440 px, with a Hindi phone pass and spot checks in light, dark, outdoor and Windows forced-colors modes. Check normal text contrast of at least 4.5:1 and visible control boundaries and focus indicators against adjacent colors. Verify keyboard use, the chart table toggle, row links and sorting.
- Run the affected web component tests during each batch. At rollout, run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:e2e` and `pnpm perf:bundle`. Use the existing responsive, accessibility and workspace Playwright suites. Record results and the matched screenshots with the implementation review.

**Delivery order.** Baseline → Home pilot → standalone Dashboard and rail → forms → chart/table refinements and regression. Review the Home screenshot pair first so typography, header height and the lane detail can be adjusted before they affect a second page.

Paths beginning with `features/`, `components/` or `styles/` are relative to `apps/web/src/`.
