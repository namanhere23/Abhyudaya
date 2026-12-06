# Phase 10 — Analytics engine and the four performance metrics

**Priority:** P1 · **Depends on:** P08, P09 (pure maths can start after P02)
**Owned paths:** `packages/core/src/analytics/**`, `apps/api/src/modules/analytics/**`, `apps/api/src/jobs/analytics-run.ts`

## Objective and scope
Implement PRD §15 analytics as transparent, versioned, explainable calculations in `@khel/core` (so device
and server agree), plus the brief's **four headline performance metrics** for every athlete.

## Features implemented
* **Norms:** LMS z-score/percentile, sign flip for lower-is-better tests, provisional labels below 50 per
  band, norm fitting (per age-year/sex band: median M, coefficient S, Box-Cox L by profile likelihood) from
  the data; versioned `norm_tables`.
* **Conditional progress** `c = (z2 − r·z1)/√(1−r²)` with r by test/age band/interval from config or fitted;
  **RCI** with SEM from typical error; composite c with sport goal-test weights.
* **Status** (On track, Watch, Stalled, Declining, Insufficient data) per §15.4 with thresholds from
  `config_settings` (versioned rule set id stored with every status).
* **Performance metrics** — Strength/Power, Speed, Endurance, Agility/Mobility:
  - `metric_definitions` (code, names, description, formula type, scale 0–100, version) and
    `metric_test_mappings` (metric, test, weight, sport/age applicability) — all data;
  - score = weighted mean of available mapped test percentiles (age/sex normed, method-adjusted), re-weighted
    over available tests, with minimum-coverage rule; band labels from config;
  - per metric: current score, history series (per assessment cycle), contributing results, benchmark
    comparison (sport/age/sex/level benchmark converted to metric scale), trend (slope over last N cycles +
    reliable change), and an explanation object (formula, weights, inputs, norm versions) rendered as
    "How is this calculated?".
* **Benchmarks & gaps:** per sport/event/age category/sex/level; gap in units and %, projected time to target
  from expected improvement rate, or "not reached on current trend"; focus areas from `focus_area_rules`
  naming the gap metrics that triggered them.
* **Maturity & relative age:** Mirwald (with sitting height) / Moore (without) maturity offset with error
  range and validated age range; early/on-time/late categories; maturity-adjusted percentile; relative-age
  quarter.
* **Data quality:** plausibility, personal-history outliers, digit preference (chi-square), identical-value
  patterns, implausible improvement (> 5 TE in 4 weeks), late entries; Institution DQ score (30/25/25/20 from
  config).
* **Run job:** after result/attendance sync and nightly; recompute dependent values on correction; close alerts
  raised on wrong data with "data corrected"; every derived value stores inputs, method and versions.
* API: `GET /athletes/:id/analytics`, `/athletes/:id/metrics`, `/athletes/:id/metrics/:code`,
  `/explain/:derivedId`, `POST /admin/analytics/run`.

## Detailed tasks
See IMPLEMENTATION_PLAN P10-T01…T10.

## Expected outcomes
Every result has a percentile; every athlete has a status and four metric scores with explanations.

## Tests
* **Golden values:** LMS z for known L/M/S triples (incl. L = 0 branch); Φ accuracy; conditional progress and
  RCI hand-computed cases; status rule table (one test per row of §15.4 incl. injury exclusion and attendance
  < 60%); Mirwald/Moore against published worked examples; digit-preference chi-square.
* **Metric engine:** weights re-normalise when a test is missing; below coverage → insufficient; config change
  changes score without code change; explanation lists every input.
* **Parity:** 10,000 random cases, device path (core) vs server path (job) within 0.1 percentile point.
* **API:** recompute on correction within the job; derived rows carry versions.

## Acceptance criteria
FR-ANL-01…10 acceptance criteria; metric requirements from the brief (current score, history, related
assessments, benchmark comparison, trend, explanation) for all four metrics.

## Completion checklist
- [ ] T01 norms  - [ ] T02 progress  - [ ] T03 status  - [ ] T04 metrics  - [ ] T05 gaps/focus
- [ ] T06 maturity/RAQ  - [ ] T07 data quality  - [ ] T08 run job  - [ ] T09 API  - [ ] T10 tests green

## Known issues and next steps
* Demo norms are fitted on synthetic data and labelled as such (PRD App. C.1).
