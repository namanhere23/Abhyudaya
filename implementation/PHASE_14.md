# Phase 14 — Talent pipeline, selection and trials

**Priority:** P2 · **Depends on:** P10 · **Parallel with:** P13, P15, P16
**Owned paths:** `apps/api/src/modules/talent/**`, `packages/core/src/analytics/talent.ts`,
`apps/web/src/features/talent/**`, `apps/mobile/src/screens/talent/**`

## Objective and scope
AI talent identification as a screening aid (PRD §10.6, §15.6, FR-TAL-01…05, FR-ASM-09): watchlist,
nominations, selection events with panels, trials and fairness views.

## Features implemented
* Talent signal: weighted (config) maturity-adjusted percentile on goal tests, progress rate (mean c over 2–3
  cycles), verified competition performance; bootstrap uncertainty over measurement error; flag rules (lower
  bound ≥ cohort P85; fast learner; late developer); unverified exceptional results never contribute.
* Watchlist with filters (sport, age, sex, district, institution, signal strength); each entry shows
  components, interval, RAQ, maturity, verification; evidence view.
* Nominations by coaches with reason/evidence; district acknowledgement within 14 days else escalation;
  review actions monitor / invite to trials / not now with reasons and history.
* Selection events: criteria (sport, age band, intake), candidate pool built from criteria, panel members
  with time-limited access, conflict check (exclude hostel/college staff), side-by-side comparison of 2–6
  candidates with names masked by default, trial results, decisions with reasons, notifications, audit.
* Trials: prospects with minimal data + consent, testing via assessment module, merit lists, retention
  purge after 12 months unless guardian opts into talent pool.
* Make-up panel: shortlist vs eligible pool by sex, district, RAQ, maturity.
* Bilingual evidence-pack PDF.

## Detailed tasks
See IMPLEMENTATION_PLAN P14-T01…T09.

## Tests
* **Unit:** signal composition, bootstrap interval reproducible with seed, flag rules, late-developer rule.
* **API:** unverified exceptional excluded; nomination escalation after 14 days; panel access expires; masked
  names unless unmasked by authorised role; retention purge job; decisions require reason.
* **Component:** comparison view 2–6 candidates; make-up chart.

## Acceptance criteria
FR-TAL-01…05, FR-ASM-09.

## Completion checklist
- [ ] T01 signals  - [ ] T02 watchlist  - [ ] T03 nominations  - [ ] T04 selections  - [ ] T05 trials
- [ ] T06 make-up  - [ ] T07 evidence PDF  - [ ] T08 UI  - [ ] T09 tests green

## Known issues and next steps
* Signal is labelled "screening aid" until back-tested on real outcomes.
