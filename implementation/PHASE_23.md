# Competition planning implementation

The chat workspace and downloadable athlete and coach roadmaps are documented in [Phase 24](PHASE_24.md).

Scope and acceptance criteria follow [the strategic planning plan](../AI_SPORTS_INTELLIGENCE_IMPLEMENTATION_PLAN.md). Owned paths are the strategy core, API and web modules, strategy schema and their registrations. Validate role/scope and consent, signed shortfalls, deduplication, partial programs, scenario constraints, bilingual display and provider fallback before release.

## Delivered

- [x] The scenario workspace applies the active institution or squad’s feature override and checks production pilot enrollment.

- [x] Capability-gated English and Hindi workspace with private immutable revisions, date-bounded evidence handles and live authorization on replay.
- [x] Category quotas, incomplete-program handling, scoped roster coverage, signed performance gaps, date-deduplicated history and separately identified related assessments.
- [x] Capacity matching across camps, coach/facility and athlete day conflicts, reserve reassignment, closures and baseline comparisons.
- [x] Grounded Meta claim ordering, bilingual local fallback and an independently configurable provider switch.
- [x] Recoverable database-backed refreshes with leases and idempotent request identifiers.
- [x] Independent review, stale-evidence checks, audited coach profile access, verified finals or same-protocol retests for milestones, and watermarked PDF export.

## Validation

The Node 24 workspace regression run passed 834 tests in 128 files. The focused run passed 16 tests including background refresh replay, provider failures, invalid claims, independent approval, retests, disabled access and the progress/credential checks. All workspace types, ESLint and the web/PWA build passed. First-load JavaScript measured 227.7 KB gzip against the 250 KB budget.

The local PGlite demo used 198 synthetic athletes, two award categories and 35 scoped candidate rows. Twenty sequential deterministic analyses through the web proxy took 90 ms at p50 and 256 ms at p95. The live optional Meta call returned validated claims for a six-award ceiling and two allocated places. At a 390 px viewport the live planner fit the screen and displayed both allocations. An axe WCAG 2.1 A/AA scan of the populated report found zero serious or critical violations in English at 1366 px and Hindi at 390 px.

A separate password-protected, disposable PostgreSQL 18 cluster applied the migrations, loaded reference and synthetic data, replayed saved evidence and handled simultaneous edits to one revision with one successful write and one conflict. The reproducible probe is [strategy-postgres-smoke.ts](../apps/api/src/scripts/strategy-postgres-smoke.ts). The production target remains PostgreSQL 16.

All 21 Playwright scenarios passed together on the final fresh seed in 9.1 minutes. The earlier run identified slow live district summaries after bulk seeding. Refreshing database statistics brought the district dashboard to 120 ms and athlete profiles to 48 ms at p95 in the final run, against the original 400 ms budget. The uncached state dashboard took 693 ms against its 4 s budget.

## Wider release gates

- [ ] Exercise production PostgreSQL concurrency, backup/restore and retention with the deployment operator.
- [ ] Obtain coach and Directorate acceptance for eligibility, fairness, timing/award assumptions and bilingual terminology.
- [ ] Validate real field and outcome data before offering the optional P28 medal probabilities.

See the [operator and demonstration guide](../docs/strategy-pilot.md).
