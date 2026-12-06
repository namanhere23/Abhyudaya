# Phase 11 — Athlete profile, dashboard, goals and development roadmap

**Priority:** P1 · **Depends on:** P10
**Owned paths:** `apps/api/src/modules/athlete-insights/**`, `apps/api/src/modules/goals/**`,
`apps/web/src/features/athlete-profile/**`, `apps/mobile/src/screens/athlete-profile/**`

## Objective and scope
Make every athlete's profile the product's showcase screen (PRD S5): an individual performance dashboard
built around the four headline metrics, with history, benchmarks, trends, explanations, goals and a
development roadmap — on web and mobile.

## Features implemented
* Dashboard aggregate API (one call): identity header (photo, names in both scripts, State Athlete ID, QR,
  sport, institution, coach, age, RAQ, maturity), status chip + one-line reason, the four metric cards,
  latest results with percentiles, trajectory with expected band, gaps & focus areas, competitions, training
  load and attendance, open cases, gamification summary.
* Metric detail (per metric): current score + band, history chart, contributing assessment results,
  benchmark line(s), improvement trend (per cycle change and slope), "How is this calculated?" panel listing
  formula, mapping weights and inputs.
* Training history (sessions, attendance, load by week) and assessment history (per test, all events) with
  filters.
* **Goals & roadmap:** goals linked to a metric, test or benchmark with target value and date; created by
  coach (athlete may propose); milestones auto-suggested from benchmark ladder (district → state → national
  levels from `benchmarks`); progress percentage computed from latest results; roadmap timeline view.
* Mobile: the same profile adapted to a phone (metric cards grid, swipeable detail, goals list).

## Detailed tasks
See IMPLEMENTATION_PLAN P11-T01…T07.

## Expected outcomes
The Asha demo story (PRD §9.4) is fully visible on her profile.

## Tests
* **API:** aggregate respects scope and field masking; metric detail returns history + inputs; goal progress
  computation; roadmap milestones from benchmarks.
* **Component:** MetricCard (score, delta arrow, benchmark marker, insufficient-data state), MetricDetail
  chart table view, GoalCard progress, Roadmap timeline.
* **E2E (P20):** open Asha → open Speed detail → read explanation → add goal.

## Acceptance criteria
Every metric shows current score, history chart, related results, benchmark comparison, trend and
explanation; the profile works at 375 px width.

## Completion checklist
- [ ] T01 aggregate  - [ ] T02 goals/roadmap  - [ ] T03 history  - [ ] T04 web profile
- [ ] T05 web goals  - [ ] T06 mobile  - [ ] T07 tests green

## Known issues and next steps
* Gamification summary block is filled once P16 lands (empty-state until then).
