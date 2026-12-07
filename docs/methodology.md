# Methodology note

How Khel Pragati turns measurements into scores, statuses, alerts and signals. Every formula lives once
in `packages/core/src/analytics` and runs the same way on the server and, offline, on a device. Every
threshold, weight and cut-off below is data: it is a reference seed default (`packages/db/seeds/reference`)
that the technical committee can change in the admin console, with effective dates and an audit trail. The
section numbers refer to the PRD.

## 1. Norm-referenced scores (§15.2)

Each test result is compared with the norm for the athlete's age and sex using the LMS method (Cole and
Green): `z = ((x/M)^L − 1) / (L·S)`, or `ln(x/M)/S` when L = 0, with L, M and S interpolated for the exact
age. For tests where lower is better (sprints, agility runs) the sign is turned round, so a higher z and
percentile always mean a better performance. Percentile = Φ(z). Norm tables are versioned, and each score
records the norm version it used. Until state norms exist, the defaults are marked provisional, and so are
the scores computed from them.

## 2. The four performance metrics (§15.1)

Speed, Strength / Power, Endurance and Agility / Mobility are each a weighted mean of the percentiles of
the tests mapped to them (`metric_test_mappings`). Only the latest result of each test counts. A mapping
can be for all sports or one sport (a sport's mapping replaces the general one), for an age range, and for
a period. A cycle uses the mappings valid on its last day, so a weight change applies to tests taken from
the day it takes effect.

`score = Σ wᵢ·Pᵢ / Σ wᵢ` over the mapped tests measured. The weights are re-normalised over what was
measured, and the share of weight that was measured is the coverage. Below the metric's minimum coverage
the score is withheld ("Insufficient data"), never guessed. Bands (e.g. Developing, Good, Excellent) come
from `metrics.bands`. **How is this calculated?** on the profile shows every input, weight and the norm
version.

## 3. Progress between assessments (§15.3)

* **Conditional progress** (Cole 1995): `c = (z₂ − r·z₁) / √(1 − r²)`, where r is the correlation of
  z-scores over the interval (`analytics.progress.r`, a default with per-test overrides). It is about
  standard normal for typical progress, so it does not penalise athletes who started high.
* **Reliable change** (Jacobson and Truax): `RCI = (x₂ − x₁) / (√2·SEM)`, with the SEM taken as the test's
  typical error (Hopkins). It is oriented so that positive means better, also for timed tests.
* **Composite progress**: the weighted mean of c over the sport's goal tests
  (`analytics.composite_weights`), re-normalised over the tests with a c this cycle.

## 4. Progress status (§15.4)

Rules from the versioned set `analytics.status.thresholds`, checked in this order:

1. **Insufficient data**: too few assessments in the window, the latest one too old, or no progress score.
2. **Declining**: composite c at or below the declining cut-off and at least one reliable fall.
3. **Stalled**: composite c below the stalled cut-off over the required cycles. Below the attendance
   minimum an athlete is shown as **Watch** with the reason instead, and an absence alert is raised.
4. **Watch**: borderline progress.
5. **On track**: otherwise.

Each status stores its reasons and the rule version. Families see the reasons in plain words.

## 5. Maturity and relative age (§15.7)

Maturity offset (years from peak height velocity) uses the sex-specific Mirwald/Moore equations from
height, sitting height, weight and age. It is shown only within the equations' validated age range and is
labelled as an estimate with about ±0.5 years of error. Relative age is the quarter of the selection year,
from the cut-off date `analytics.relative_age_cutoff`. The talent and selection screens show both, to
counter the relative-age effect.

## 6. Alerts and cases (§15.5)

Alert rules (`alert_rules`) watch the statuses, attendance, wellness, injuries and data quality. A rule
that fires opens a case with an owner and a due date. Cases escalate up the chain when they are overdue,
and they close with an outcome. A case can only be closed as "Recovered" when a measurement was taken
after it opened.

## 7. Talent signals (§15.6)

A screening aid, never a selection decision. The signal is a weighted blend (`talent.signal`) of:

* maturity-adjusted performance on the sport's goal tests;
* progress rate (mean conditional progress);
* verified competition performance.

A seeded bootstrap re-draws each test's z within its measurement error, which gives an interval (shown as
a range). The same inputs give the same interval. Athletes are compared within cohorts of the same sport,
sex and age band. Cohorts below `cohortMinSize` raise no flags. Flags: lower bound at or above the
cohort's P85, fast learner (short training age, top progress), and late developer (behind on maturity but
high maturity-adjusted percentile). Selection pools show names masked as codes, and a make-up check by sex,
district, relative-age quarter and maturity.

## 8. Coach development (§15.8)

* **Descriptive**: the exposure-weighted mean composite c of a coach's athletes, with an interval. Its
  standard error uses Kish's effective sample size, so a few long-exposure athletes do not look like a
  large squad.
* **Funnel plot** (Spiegelhalter 2005): each coach is plotted against the number of athletes, with control
  limits `target ± z·σ/√n` (`dashboards.settings.funnelLevels`). Coaches are never ranked.
* **Coach Development Index** (Release 2): the mixed model `c = β₀ + βᵀx + u_coach + v_institution + ε`,
  estimated by empirical Bayes with EM for the variance components. Partial pooling pulls coaches with few
  athletes towards the average. A coach is called above or below expected only when the posterior
  probability passes the configured threshold, and a leave-one-athlete-out check turns a fragile category
  into "As expected".
* Coaches see their own review first; officers see it after the coach's notes window, or earlier if the
  coach shares it.

## 9. Data quality (§15.10)

Checks for digit preference (a chi-square test of the last recorded digit against a uniform spread, which
catches testers who round to 0 or 5), identical values across many athletes, and implausible improvement.
Flagged results go to the verification queue before they count. The Institution Data Quality Score
(0–100) is a weighted mean of completeness, timeliness, validity and verification, with weights from
configuration.

## 10. AI features

Narratives, score-sheet extraction and voice entry use the Claude API behind adapters. Each has a
deterministic fallback, so the platform works without a key. Narratives only restate computed numbers.
Extracted results are always reviewed by a person before they are saved. Video measurement uses
in-browser pose estimation; the video stays on the device unless it is saved as evidence.

## Limits

The default norms, weights and cut-offs are starting points for the technical committee and the pilot
(PRD items marked [C]); they are not validated for Uttar Pradesh. Every score therefore shows its norm
version and whether it is provisional.
