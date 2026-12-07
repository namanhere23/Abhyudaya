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

## Differences from the plan
* **Model maths.** The model is pure code in `@khel/core` (`analytics/coach-index.ts`). The server runs it once per review period.
  * Variance components (coach, institution, residual) are fitted by EM. The fit stops when the largest change, relative to σ², is below 1e-6, or after 2,000 iterations.
  * Each coach effect is the posterior mean of u_j with an interval at `coaching.thresholds.interval` (80%).
  * "Above" and "Below" need a probability of at least `probabilityThreshold` (0.9) and an eligible unit. Every other unit is "As expected", or "Not enough data" when below the thresholds.
  * The leave-one-athlete-out check refits with the variance components held fixed. A category that one athlete flips is shown as "As expected" and flagged.
* **Periods.** Reviews run for the period ends in `coaching.review.periodEnds` (quarter ends) over a `windowMonths` (12-month) window.
  * The daily scheduler computes any period that is due, after the full analytics run. `POST /coaching/run` runs it on demand.
  * Coaches are notified only for the current period, never for back-filled ones.
* **Units.** A unit is one coach in one sport. A coach heading squads in two sports gets two rows.
  * Exposure is the overlap of the head-coach assignment, the enrolment and the window.
  * Covariates come from `coaching.covariates`, so they are configuration, not code.
* **Notes window.** Each review stays private to the coach until `sharedAt`, which is the run time plus `coaching.notes_window_days`. The coach may share it earlier. A re-run keeps the original `sharedAt`.
* **Funnel and self-position.** Control limits come from the server (`funnelLimits` at `coaching.review.funnelLevels`, 80% and 95%). The web draws them with a new `meanFunnelSpec` preset.
  * Officials see the funnel plus a list of coaches by name. The chart's table orders coaches by number of athletes, never by value.
  * A coach sees their own point among other coaches' points, which carry only n and the value: no names, no ids.
* **Overdue plan actions.** These are a separate endpoint (`GET /coaching/plan-actions/overdue`) shown on the officials' coaching page. The district dashboard itself arrives in Phase 17.
* **Survey anonymity.** A response has a random id and the survey's opening date as its timestamp. Who answered is kept in a separate participation table, only to stop a second answer. The answer route is not audited, because an audit event would tie the athlete to the moment the answer was stored.
* **Web location.** The web pages are in `apps/web/src/features/coaching/` instead of `features/coaches/`. The routes are:
  * `/coaching` (officials);
  * `/coaching/me` (coach);
  * `/coaching/requests`;
  * `/coaching/survey` (athlete);
  * `/coaches/:id/development`.
  The coach search gains a "Development category" filter for officials, and the coach profile links to the review.
* **Mobile location.** The phone screen is `apps/mobile/src/screens/CoachReviewScreen.tsx` with logic in `lib/coaching.ts`, following the flat layout, instead of `screens/coach-review/`. The coach's own latest review is cached for offline reading. Notes and requests need a network and are validated with the API's schemas.

## Tests
* 579 passed / 0 failed (`pnpm test`, 77 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase (38 tests):
  * Core: 11 tests. Covered:
    * descriptive summary weighting with effective n;
    * shrinkage pulls small squads towards the mean;
    * 80% intervals cover about 80% of simulated true effects;
    * category rules and eligibility;
    * the influence check;
    * funnel limits;
    * feedback aggregates hidden below the minimum;
    * period ends;
    * the input schemas.
  * API: 14 tests. Covered:
    * runs, thresholds and `sharedAt` kept on a re-run;
    * the scheduler tick notifies once;
    * the notes window and sharing early;
    * 403 for another coach and for an institution head, and 404 for another district;
    * funnel order and scope counts, with anonymous others in the self-position;
    * the coach category filter;
    * history and profile;
    * overdue plan actions;
    * request decisions with 400, 200 and 409, plus notifications;
    * the survey: every item answered, one answer per athlete, no athlete id, no audit event, and hidden below 5 answers.
  * api-client: 1 test (URLs and methods).
  * Web: 8 tests. Covered:
    * the funnel-of-means preset;
    * the coach's review with ranges, context and the private notes window, plus sharing and adding a note;
    * no numbers when data is insufficient;
    * a coach's request;
    * the officials' funnel with the by-name list and overdue actions, and opening the survey;
    * recording a plan, closing an action and deciding a request with a reason;
    * the category filter for officials only;
    * the athlete survey needing every item answered.
  * Mobile: 4 tests. Covered:
    * the offline cache, without hiding server errors;
    * the latest period per sport, with its range;
    * note and request validation.
* A one-off run on the full-scale demo data (scale 1) gave these categories:

  | Period end | Above | As expected | Below | Not enough data |
  | --- | --- | --- | --- | --- |
  | 31-12-2025 | 0 | 0 | 0 | 66 |
  | 31-03-2026 | 0 | 10 | 0 | 56 |
  | 30-06-2026 | 2 | 53 | 1 | 10 |
  | 30-09-2026 | 0 | 65 | 1 | 0 |

  So the demo funnel is populated. The test seed (scale 0.15, 3 athletes per squad) leaves every coach under the thresholds, so the API tests lower the thresholds through the config service.

## Completion checklist
- [x] T01 profile  - [x] T02 summary  - [x] T03 index  - [x] T04 notes/plans/requests/survey
- [x] T05 funnel/self-position  - [x] T06 web  - [x] T07 mobile  - [x] T08 tests green

## Known issues and next steps
* **Empirical Bayes, not MCMC.** The index uses empirical Bayes instead of a full Bayesian (MCMC) fit, for runtime simplicity. Intervals therefore do not carry the uncertainty in the variance components. The methodology note says so.
* **Influence check.** The leave-one-athlete-out check holds the variance components fixed instead of refitting them.
* **Demo attendance.** Demo training sessions exist only from 03-11-2026. Review attendance and the profile's logging rate are therefore thin for earlier periods.
* **Overdue actions.** Overdue plan actions are listed on the coaching page. They join the district dashboard in Phase 17.
* **Unaudited survey answers.** Survey answers are not audited, by design (see above). Opening a survey and every other coaching write are audited.
* **Phone scope.** The phone shows only the coach's own latest review, notes and requests. History charts, plans, the funnel and survey results are on the web.
