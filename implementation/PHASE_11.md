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

## What was delivered
* **Core** (`packages/core/src/goals`): goal progress (share of the way from baseline to target, for
  lower-is-better tests too; share of time elapsed; on-schedule flag) and milestones suggested from the
  benchmark ladder. The server, web and phone all use it.
* **API:**
  * `GET /athletes/:id/dashboard` (`modules/athlete-insights`) returns everything in one call:
    * identity header with coach, squad and QR, and no contact details;
    * status with its first reason, and the analytics;
    * trajectory against the Watch and Stalled bands;
    * training load and attendance, goal summary, competitions, open cases, and badges and records.
    A block the caller may not see is `null`, so one screen serves every role.
  * `GET /athletes/:id/history/training` (sessions with attendance, RPE and load, by date range) and
    `/history/assessments` (every current valid result per test, with percentiles).
  * Goals (`modules/goals`): `GET /athletes/:id/goals` (goals with progress and milestones, plus the
    roadmap timeline), `POST …/goals/preview`, `POST …/goals` and `PATCH /goals/:id`.
    * Coaches set goals; the athlete proposes, and may only withdraw their own proposal.
    * Optimistic concurrency and audited writes.
    * New grant `goals.view`; config keys `goals.schedule_tolerance` and `goals.milestone_titles`
      (English and Hindi).
* **Sync:** a `goals` bucket without coach notes (bucket shape 4); the reference pack carries the
  schedule tolerance.
* **Web** (`features/athlete-profile`):
  * The profile opens on a **Dashboard** tab: header, status with reason, the four metric cards,
    trajectory chart with bands, latest percentiles, focus areas, training, goals, competitions, cases
    and badges.
  * **Goals and roadmap** tab: goal cards with a progress bar and an "expected by now" tick, milestones,
    accept, close and withdraw actions, the add-goal dialog with suggested milestones, and the roadmap
    timeline.
  * **History** tab: per-test charts and the training table, filtered by date range.
  * Metric detail draws benchmark levels as reference lines and adds a change-per-cycle table.
  * The open tab is kept in the URL.
* **Mobile:**
  * The four metrics as a card grid; tapping one lists its score per cycle.
  * A Goals section, with progress computed offline from synced results.
* **i18n:** English and Hindi for all of the above.

## Differences from the plan
* Web code is in `features/athlete-profile` and the tabs are added to the existing profile page; the
  mobile screen extends `screens/AthleteScreen.tsx` instead of a new `screens/athlete-profile/` folder.
* "Swipeable" metric detail on mobile is a tap-to-expand history under the grid. It works with screen
  readers and needs no gesture library.
* The roadmap is part of the goals list response (`timeline`), not a separate endpoint.
* Goals are read-only on the phone; they are set on the web.
* Milestones are suggested for test goals from the test's benchmark (or norm) levels, and for metric
  goals from the metric levels in `benchmarks.policy`.

## Tests
* 431 passed / 0 failed (`pnpm test`, 58 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase:
  * Core: 7 goal tests (progress for both directions, clamping, behind schedule, no baseline, milestones
    between baseline and target, skipped levels).
  * API: 11 tests. The dashboard covers Asha's story, contact details never included, blocks by role,
    and scope (self, other athlete, other squad's coach). History covers order, percentiles, date range
    and load. Goals cover:
    * preview from the ladder, and creation with progress and audit;
    * athlete proposals, the coach-only accept and close, and 412 on a stale version;
    * missing target and scope;
    * goals sync without notes.
  * api-client, web (8 tests: dashboard story, trajectory table with bands, profile tabs by capability,
    goal card progress, accept and withdraw, roadmap order with reached and overdue, add goal with
    suggested milestones, plus the updated metric dialog) and mobile (metric history, goal progress
    from synced results, offline repository).
* The duplicate-detection recall test (P07) got an explicit 30 s budget: it is deterministic but
  passed the 5 s default under the full parallel suite.

## Completion checklist
- [x] T01 aggregate  - [x] T02 goals/roadmap  - [x] T03 history  - [x] T04 web profile
- [x] T05 web goals  - [x] T06 mobile  - [x] T07 tests green

## Known issues and next steps
* Gamification summary block is filled once P16 lands (empty state until then); competitions once P12
  lands; open cases once P13 lands.
* The E2E path (open Asha, open Speed detail, read the explanation, add a goal) is scripted in P20.
* Goal status is changed by people; marking goals achieved automatically when a result meets the target
  can follow with the alerts and notifications work (P13).
