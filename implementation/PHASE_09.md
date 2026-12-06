# Phase 09 — Assessments and test day

**Priority:** P1 · **Depends on:** P07 · **Parallel with:** P08, P12
**Owned paths:** `apps/api/src/modules/assessment/**`, `apps/web/src/features/assessments/**`,
`apps/mobile/src/screens/tests/**`

## Objective and scope
Implement the versioned test library, batteries, test-day mode and result validation (PRD §10.2,
FR-ASM-01…09 except trials which land in P14) that feed the analytics engine.

## Features implemented
* Test library (reference data, editable): code, en/hi names, quality measured, unit, direction, protocol
  text, equipment, attempts and scoring rule (best/mean of N), plausibility ranges by age and sex, typical
  error, applicable ages and sports, allowed methods. Editing creates a new version; results keep theirs.
* Batteries: state general battery + sport-specific; resolution by age, sex and sport.
* Assessment events: institution, date, battery, surface, indoor/outdoor, temperature, administrator, timing
  method; hand-timing adjustment from config.
* Results: all attempts stored, scoring rule picks the counted value; method, device, entered-by; append-only
  with `supersedes_id` corrections; triggers analytics recompute.
* Validation: plausibility range block with reason; change > 3 typical errors from last result requires
  confirmation; absent/injured reasons.
* Exceptional results (> 99th percentile or past configured record threshold) held for evidence + district
  verification; excluded from talent signals until verified.
* Schedules: core battery every 8–12 weeks (config); due/overdue lists; overdue > 100 days raises alert.
* Printable bilingual score sheets with athlete QR codes; photo evidence attachment for paper mode.
* Web: test library admin, test-day station (protocol card, athlete queue, QR scan, numeric keypad,
  stopwatch with laps, validation strip, review grid, submit/lock).
* Mobile: same station offline with instant feedback (percentile, change, status) computed on device from
  cached norms via `@khel/core`.

## Detailed tasks
See IMPLEMENTATION_PLAN P09-T01…T10.

## Files and modules involved
API `modules/assessment/{tests,batteries,events,results,verification,schedules,sheets}.ts`;
`packages/core/src/assessment/{scoring,validation,method-adjust}.ts`; web/mobile test-day components.

## Expected outcomes
A full test day can be run on a phone offline and submitted, with instant feedback.

## Tests
* **Unit:** scoring rules; plausibility by age/sex; 3-TE confirmation; hand-timing adjustment; battery
  resolution ("U14 girl in hockey resolves to configured battery").
* **API:** test edit creates version; result correction is append-only; exceptional result held and
  excluded; verification by district officer only; overdue list.
* **Component:** numeric keypad entry, stopwatch laps, validation strip.

## Acceptance criteria
FR-ASM-01…08 acceptance criteria.

## Completion checklist
- [ ] T01 library  - [ ] T02 batteries  - [ ] T03 events/results  - [ ] T04 validation  - [ ] T05 exceptional
- [ ] T06 schedules  - [ ] T07 sheets  - [ ] T08 web  - [ ] T09 mobile  - [ ] T10 tests green

## Known issues and next steps
* Hand-timing correction constants await the local calibration study **[C]**; they are config values.
