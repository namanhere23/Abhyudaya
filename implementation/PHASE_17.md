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

## Completion checklist
- [ ] T01 aggregation  - [ ] T02 institution  - [ ] T03 district/state  - [ ] T04 facilities  - [ ] T05 DQ
- [ ] T06 reports  - [ ] T07 exports  - [ ] T08 saved views  - [ ] T09 mobile  - [ ] T10 tests green

## Known issues and next steps
* The institution monthly report follows a proposed layout until the department's current format is shared **[C]**.
