# Phase 15 — Coach development, coach dashboard and effectiveness

**Priority:** P1/P2 · **Depends on:** P10 · **Parallel with:** P13, P14
**Owned paths:** `apps/api/src/modules/coaching/**`, `packages/core/src/analytics/coach-index.ts`,
`apps/web/src/features/coaches/**` (dashboard/review parts), `apps/mobile/src/screens/coach-review/**`

## Objective and scope
Fair, context-adjusted coaching effectiveness evaluation (PRD §10.7, §15.8, FR-COA-01…06, 08) and an
individual coach dashboard with athlete-development analytics and historical charts.

## Features implemented
* Coach profile aggregate: qualifications, experience, sports, squads, assigned athletes, logging rates,
  attendance, test coverage, athlete status mix, metric improvements of athletes.
* Descriptive summary: exposure-weighted mean composite c with 80% interval, retention, attendance, context
  (baseline mix, age mix, Facility Index, athletes per coach); shown only above thresholds (config).
* **Coach Development Index (R2):** hierarchical model `c_ijk = β0 + βᵀx + u_j + v_k + ε` estimated with
  empirical-Bayes partial pooling (REML-style variance components) — posterior mean and interval of u_j;
  categories Above / As expected / Below / Insufficient (P ≥ 0.9 rules); leave-one-athlete-out influence
  check downgrades flipping categories to "As expected".
* Funnel plot data for officials (no ranked list); coach sees own position against an anonymous
  distribution; coaches never see each other's summaries.
* Context notes (7-day window before sharing upward), development plans (actions, owners, due dates,
  overdue on district dashboard), coach requests (equipment/assistant/training) with decisions, anonymous
  athlete feedback survey (fixed items, age ≥ 12, aggregates only when n ≥ 5).
* Historical charts: index over periods, athletes' mean metric scores over time.
* Coach search with filters (in P07) gains effectiveness category filter for officials.

## Detailed tasks
See IMPLEMENTATION_PLAN P15-T01…T08.

## Tests
* **Unit:** shrinkage pulls small squads to the mean; category rules; influence check; interval coverage
  simulation (≈ 80%).
* **Authorization:** coach A cannot read coach B's summary (403), district officer can within district;
  survey aggregates hidden below 5 responses.
* **API:** notes window, plan overdue listing, request decisions.

## Acceptance criteria
FR-COA-01…06, 08 acceptance criteria; never a ranked list in official views.

## Completion checklist
- [ ] T01 profile  - [ ] T02 summary  - [ ] T03 index  - [ ] T04 notes/plans/requests/survey
- [ ] T05 funnel/self-position  - [ ] T06 web  - [ ] T07 mobile  - [ ] T08 tests green

## Known issues and next steps
* Full Bayesian (MCMC) fit is replaced by empirical Bayes for runtime simplicity; documented in methodology.
