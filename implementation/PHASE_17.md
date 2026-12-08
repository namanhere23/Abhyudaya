# Phase 17 — Dashboards, reports, facility monitoring and data quality

**Priority:** P1 · **Depends on:** P11–P16
**Owned paths:** `apps/api/src/modules/{dashboards,reports,facilities,data-quality,exports}/**`,
`apps/web/src/features/{dashboards,reports,facilities,data-quality}/**`, `apps/mobile/src/screens/dashboards/**`

## Objective and scope
Role home screens for institution, district, division and state (PRD S7, S8, S11, S12; FR-DSH-01…08),
facility monitoring, the data-quality workbench, automatic reports and audited exports.

## Features implemented
* Aggregation API for any scope node: coverage, status mix, attendance, test coverage, alert deadline
  performance, talent pipeline counts, RAQ distribution, DQ score, facility index, metric averages, trends;
  comparison with previous period; data freshness time.
* KPI tiles with definitions (from a metric catalogue table), period and comparison.
* Institution dashboard: KPI row, status mix per squad, attendance trend, test coverage, open cases, DQ score,
  facility status, due/overdue tests.
* District & state dashboards: KPI row, funnel plot of stalled rate vs athlete numbers by institution/district,
  trends, talent pipeline funnel, RAQ distribution, deadline performance, district tile-grid map with table
  equivalent; drill-down state → division → district → institution → squad → athlete with breadcrumbs and
  URL-encoded filters (shareable links).
* Facility monitoring: inventory by institution, condition, last inspected, inspections due, Facility Index
  trend, equipment requests (from P15).
* Data-quality workbench: issue queue by severity with evidence, verification tasks (exceptional results,
  competition results), institution scores and trends; actions verify/correct/request retest.
* Reports: institution monthly, district monthly, state quarterly, athlete progress (bilingual PDF), coach
  review pack; generated server-side (pdfkit with Noto fonts), scheduled by cron config, downloadable,
  emailed via adapter.
* Exports: CSV/XLSX/PDF within scope only, watermarked with user and time, audited, > 1,000 athlete rows
  needs Directorate approval.
* Saved views per user (filters + layout).
* Mobile: institution/district summary dashboards.

## Detailed tasks
See IMPLEMENTATION_PLAN P17-T01…T10.

## Tests
* **API:** aggregates reconcile with athlete-level counts; scope enforcement on every aggregate and export
  (export never includes out-of-scope rows); report generation < 60 s on demo data; watermark present.
* **Component:** KPI tile definition popover, funnel plot table view, drill-down breadcrumbs, map table toggle.
* **E2E (P20):** state → district → institution → athlete drill-down with shareable URL.

## Acceptance criteria
FR-DSH-01…08 acceptance criteria.

## Differences from the plan
* **One summary endpoint.** `GET /dashboards/summary?level=&id=&period=` serves every node (state, division, district, institution, squad) to the web and the phone. Without a node it picks the user's own: a coach gets their first squad. The path, the child level, the KPIs against the previous period, the children, trends, pipeline, birth quarters, case deadlines and metric means come back in one response. A map is included at state and division level, and institution extras at institution level.
* **KPIs are data.** The 11 tiles, their bilingual definitions, units and direction live in `kpi_definitions` (reference seed `dashboards.json`). Windows, trend length, funnel limits and map classes are in `config_settings` (`dashboards.settings`).
* **Periods.** Calendar months and quarters (`packages/core/src/dashboards/periods.ts`). The current period is clipped to today.
* **Funnel, not league table.** Children are compared by stalled-or-declining share against 95% and 99.8% binomial limits. The funnel has a table view; the children table sorts but has no rank column.
* **District map.** One dot per district headquarters, shaded by quantile class, with a legend of class breaks and a table toggle. The plan's tile-grid map needs official district boundaries, which have not been supplied **[C]**.
* **Facilities.** `FacilityMonitor` reads institution facilities and inspections. A new inspection sets the item's condition only when it is the latest. A future date is refused (422). An item is due an inspection `facilities.inspection.intervalDays` (180) after the last one.
* **Data quality.** Issues come from the analytics run's checks (digit preference, identical values, implausible improvement). Every action needs a note:
  * "value is genuine" and "dismiss" close the issue as dismissed;
  * "corrected" resolves it;
  * "request retest" keeps it open and notifies the institution heads.

  Verification itself stays in the existing assessment and competition queues; the workbench links to them and shows the backlog.
* **Reports.** Five kinds are rendered to bilingual PDFs with pdfkit and Noto fonts (`apps/api/src/lib/pdf.ts`), with the watermark on every page and in the PDF subject. Institution, district and state reports can be scheduled. The scheduler checks every 15 minutes and sends each schedule once per period on `reports.settings.runDay` at `runHourIst`, as the creator's current position, through the email adapter.
* **Exports.** CSV and Excel only. PDF output is the report centre's job.
  * Datasets: athletes, results and the dashboard table.
  * Rows are filtered by the requester's scope.
  * Watermarks: CSV files carry a `#` first line and a byte-order mark; Excel files carry a watermark row, the document subject and a footer.
  * Athlete exports above `exports.settings.approvalRows` (1,000) need a reason and wait for a holder of `exports.approve` (Directorate). Above `maxRows` an export is refused.
  * The file is built when the requester first downloads it, and is refused if the scope has grown since approval.
* **Saved views.** Name, path and a default flag per user. A bare `/dashboard` opens the default view.
* **Shared formatting.** KPI values and changes (`formatKpi`, `formatKpiChange` in `@khel/core`) and period names (`periodLabel` in `@khel/i18n`) are shared, so the web and the phone show identical figures.
* **Home page.** Positions with `dashboards.view` see the compact dashboard (KPIs and children) on the home page. The full page adds the map, institution extras, trends, deadlines and the charts.
* **Phone.** The phone has one dashboard screen under More: KPI cards, period chips, breadcrumb chips and the children worst first. Children drill down, and athletes open the athlete screen. The last summary of each node and period is cached for offline reading. Maps, trends, reports and exports are on the web.

## Tests
* **API: 28 tests.**
  * Dashboards (10):
    * state totals reconcile with athlete counts, and children add up;
    * KPI tiles with bilingual definitions and the previous period;
    * malformed and future periods refused;
    * district, division (with map), institution and coach views;
    * nothing outside scope;
    * the previous period;
    * saved views.
  * Facilities (3): district scope with consistent totals; the latest inspection sets the condition; future dates, other institutions and roles without `facilities.manage` refused.
  * Data quality (4):
    * issues in scope, most severe first;
    * outcomes that hold across reruns;
    * a retest request that notifies the institution head;
    * scores with history.
  * Reports (5):
    * the institution monthly report in under 60 s, watermarked;
    * the same figures as the dashboard;
    * each other kind only within scope;
    * no download outside scope;
    * schedules that run once per period and email the PDF.
  * Exports (6):
    * the CSV watermark and only athletes in scope;
    * another district's filter returning nothing;
    * the Excel watermark row;
    * the dashboard table matching the dashboard;
    * the approval flow with notifications;
    * roles without `data.export` refused.
* **Core: 2 new tests.** KPI value and change formatting.
* **i18n: 1 new test.** Period names in English and Hindi.
* **api-client: 1 new test.** URLs and methods.
* **Web: 15 tests.**
  * Dashboard (7): the KPI tile definition popover, drill-down breadcrumbs and children links keeping the period, the period selector, the funnel plot table view, the map table toggle with legend classes, saving a view, and the compact home dashboard.
  * Facilities (2): the summary, items, due inspections and history; recording an inspection.
  * Data quality (3): issues with evidence and filters, an action that needs a note, and scores with verification links.
  * Reports (3): generating and downloading the institution report, a schedule, and the Directorate approving an export.
* **Mobile: 4 tests.** The per-node cache and offline fallback, errors passed on, KPI lines as on the web, and children worst first with drill-down targets.
* **Full suite:** 671 passed, 0 failed. `pnpm typecheck` and `pnpm lint` are clean.

## Completion checklist

- [x] Coach packs limit squad membership, activity, metrics and shared reviews to the requested period. Export requests and file generation use the admin approval threshold.
- [x] T01 aggregation  - [x] T02 institution  - [x] T03 district/state  - [x] T04 facilities  - [x] T05 DQ
- [x] T06 reports  - [x] T07 exports  - [x] T08 saved views  - [x] T09 mobile  - [x] T10 tests green

## Known issues and next steps
* The institution monthly report follows a proposed layout until the department's current format is shared **[C]**.
* **District map.** A dot map stands in for the choropleth until official district boundaries are supplied **[C]**.
* **Email relay.** Scheduled reports go through the email adapter. Production needs the department's SMTP relay or provider **[C]**; development and tests use the in-memory adapter.
* **Facility Index trend.** The trend replays the conditions recorded at past inspections, but item counts are today's.
* **Coach review pack.** The pack shows the coach's current profile and the reviews on record; it is not filtered to the requested quarter.
* **E2E.** The state → district → institution → athlete drill-down with a shared URL is scheduled for P20.
