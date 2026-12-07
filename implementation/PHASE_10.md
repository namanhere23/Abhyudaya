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

## What was delivered
* **Core maths** (`packages/core/src/analytics`), used by both the server job and the device:
  * LMS z-scores and percentiles with the sign flip for lower-is-better tests and provisional labels;
    norm fitting per age-year and sex (profile likelihood for L, three-point smoothing).
  * Conditional progress, reliable change, the goal-weighted composite with its standard error, and the
    status rules in the §15.4 order (insufficient, declining, stalled, watch, on track), including injury
    exclusion and low attendance turning a stall into Watch.
  * The four metrics from `metric_definitions` and `metric_test_mappings`: re-weighting over available
    tests, the minimum-coverage rule, bands, trend over the last N cycles, and an explanation object.
  * Benchmarks and gaps with projected time or "not reached on current trend"; focus areas from
    `focus_area_rules`; Mirwald and Moore maturity with error range and category; relative-age quarter.
  * Data-quality checks: digit preference (chi-square), identical values, implausible improvement, and the
    institution DQ score with config weights.
* **Run job** (`apps/api/src/jobs/analytics`):
  * Loads settings and active norms from config (a metric-config hash is stored with every row), chooses or
    fits norms (demo norms are labelled `synthetic-…`), and writes only rows that changed, in small batches.
  * Recomputes after each `analytics.recompute` outbox event and every night at the configured IST hour;
    a superseding result also emits `analytics.data_corrected`, and a status change emits
    `analytics.status_changed` for the alerts module.
  * Records every run in `analytics_runs`; a second full run while one is running gets 422.
* **API:** `GET /athletes/:id/analytics`, `/athletes/:id/metrics`, `/athletes/:id/metrics/:code`,
  `/explain/:derivedId`, `POST /admin/analytics/run` and `GET /admin/analytics/runs`. New grants:
  `analytics.view` (results viewers plus athlete and guardian for themselves) and `analytics.run`.
* **Sync:** `progress_status` and `metric_scores` buckets; the reference pack carries the norm version,
  the metric definitions and the bands.
* **Web:** a Performance tab on the athlete profile (status with reasons and history, the four metric
  cards, test percentiles with gaps and projections, focus areas with their triggers, maturity and relative
  age) with "How is this calculated?" for the status and for each metric; an Analytics runs admin page.
* **Mobile:** the athlete screen shows the latest status and the four metric scores from synced rows.
* **i18n:** English and Hindi strings for all of the above.

## Differences from the plan
* The job lives in `apps/api/src/jobs/analytics/` (several files) instead of one `analytics-run.ts`.
* The phone shows the server's statuses and scores instead of recomputing them; the parity test proves the
  core path gives the same percentiles (11,376 cases within 0.1 point).
* The late-entry and holiday checks are not implemented: there is no holiday calendar yet, and late entry
  is reported through the timeliness share of the DQ score.
* The demo's planted stalled athlete (Asha Verma) was retuned so she is Stalled at both demo scales.

## Tests
* 402 passed / 0 failed (`pnpm test`, 55 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase:
  * Core: 30 tests, golden LMS values including L = 0, Φ accuracy, conditional progress and RCI, one test
    per status rule, Mirwald and Moore worked examples, chi-square digit preference, metric re-weighting,
    coverage and explanation, and the whole athlete pipeline.
  * API: 12 tests: a full run on the demo, a no-op rerun, recompute on correction with the data-corrected
    event, the parity check, scope and consent, explanation rows, runs and the in-progress refusal.
  * api-client, web (6 tests: status, metric cards, the explanation dialog, focus areas, maturity, empty
    state, runs page) and mobile (performance view).

## Completion checklist
- [x] T01 norms  - [x] T02 progress  - [x] T03 status  - [x] T04 metrics  - [x] T05 gaps/focus
- [x] T06 maturity/RAQ  - [x] T07 data quality  - [x] T08 run job  - [x] T09 API  - [x] T10 tests green

## Known issues and next steps
* Demo norms are fitted on synthetic data and labelled as such (PRD App. C.1). Real norms need a refit
  (`POST /admin/analytics/run` with `refitNorms`) once enough real results exist.
* Alerts that consume `analytics.status_changed` and `analytics.data_corrected` arrive in P13.
* A full run on the full demo (1,188 athletes) takes about 17 s; the outbox path recomputes only the
  athletes affected.
* Benchmark levels fall back to norm percentiles until the technical committee sets benchmarks **[C]**.
