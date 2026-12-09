# Abhyudaya — Master Implementation Plan

**Scope:** every MVP and Release 2 capability in the PRD (§9.3, §11, §29) plus the additional requirements
from the 2026-12-06 brief: four headline performance metrics, athlete and coach QR identities, goals and
roadmaps, gamification for athletes and coaches, filter-based search, multi-level dashboards, offline-first
mobile, Hindi/English, voice entry, AI summaries, trials, data-quality, consent, audit and WhatsApp/SMS.

**Delivery surfaces:** one Fastify API (`apps/api`) used by both the responsive web console + PWA
(`apps/web`) and the Expo mobile app (`apps/mobile`). Shared logic in `packages/core`.

**Status legend:** ⬜ Not started · 🟦 In progress · ✅ Completed · ⛔ Blocked
Live status lives in `IMPLEMENTATION_PROGRESS.md`; this file is the stable plan.

---

## 1. Repository inspection (2026-12-06)

The project folder contained only the PRD (2,940 lines). No application code, schema, tests or
configuration existed, so nothing had to be reused or migrated; the plan starts from Phase 1 foundations.
The folder sat inside an unrelated home-directory git repository, so a dedicated repository was
initialised in the project folder to keep a clean, project-only commit history.

## 2. Decisions that shape the plan

| # | Decision | Reason |
| --- | --- | --- |
| D1 | TypeScript monorepo instead of the PRD's Django | One language; the analytics engine in `packages/core` runs identically on device (offline instant feedback, FR-ASM-06) and server (FR-ANL-01 parity); shared Zod validation; one toolchain. Recorded in ADR-0001. |
| D2 | PostgreSQL in production, PGlite (embedded Postgres) for dev/test | No Docker/Postgres on the build machine; PGlite is real Postgres, so migrations and SQL behave the same. |
| D3 | Custom push/pull sync instead of PowerSync | PowerSync needs logical replication + a separate service; a scoped `/sync/pull` + idempotent `/sync/push` meets PRD §19.4 rules (append-only measurements, LWW attendance, server-wins master data, tombstones). ADR-0002. |
| D4 | Four headline metrics (Strength/Power, Speed, Endurance, Agility/Mobility) are **config-driven composites** of norm-referenced test percentiles | Brief requirement; mapping, weights, formula, benchmarks stored in `metric_definitions`, `metric_test_mappings`, `benchmarks`. |
| D5 | Coach leaderboards (brief) vs PRD FR-COA-07 "Won't: public coach rankings" | Implemented with safeguards: context-adjusted scores only, minimum-data thresholds, interval shown, visibility controlled by config (`gamification.coach_leaderboard.visibility`, default `officials_and_self`: officials see the board; a coach sees own rank + anonymous distribution). |
| D6 | AI features use adapters with deterministic fallbacks | Claude API when `ANTHROPIC_API_KEY` is set (pseudonymised inputs, grounding check, FR-NAR-04); rule/template fallbacks keep demos and tests deterministic offline. |
| D7 | Video measurement runs in the browser (MediaPipe Pose) and in the app through the same analysis code | The signal-processing (take-off/landing detection, rep counting, sprint gates) is pure TS in `packages/core/video`, tested on synthetic keypoint series. |

## 3. Phase map and dependencies

```
P01 Foundation ─► P02 Core ─► P03 Database ─► P04 API platform ─┬─► P05 Web shell ─┐
                                                                └─► P06 Mobile+sync ┤
        ┌───────────────────────────────────────────────────────────────────────────┘
        ▼
P07 Registry ─┬─► P08 Training ─────────┐
              ├─► P09 Assessments ──────┼─► P10 Analytics & metrics ─┬─► P11 Athlete profile/goals
              └─► P12 Competitions ─────┘                            ├─► P13 Alerts & notifications
                                                                     ├─► P14 Talent, selection, trials
                                                                     ├─► P15 Coach development
                                                                     └─► P16 Gamification
P11..P16 ─► P17 Dashboards, reports, facility, data quality ─► P18 AI narratives & video
P07, P13 ─► P19 Portal, privacy, admin
All ─► P20 Hardening, E2E regression, final report
```

**Parallel lanes** (safe once prerequisites are green, owned paths do not overlap):
* Lane A (web) P05 ‖ Lane B (mobile) P06 after P04.
* P08, P09, P12 in parallel after P07 (separate modules, separate web/mobile feature folders).
* Pure analytics maths in `packages/core/analytics` (P10-T01..T07) can start right after P02.
* P13, P14, P15, P16 in parallel after P10.
* P18 video signal processing (`packages/core/video`) can start any time after P02.

## 4. Phases, priorities and tasks

Priority: **P0** blocks everything after it · **P1** core product · **P2** Release-2 depth.

### P01 — Foundation and tooling (P0) · deps: none
T01 Git repo, ignore rules, editorconfig, `.env.example` · T02 pnpm workspace + root scripts · T03 TS base
config, ESLint, Prettier · T04 Vitest workspace · T05 `docs/` (PRD, ADR-0001 stack, ADR-0002 sync) · T06
planning docs · T07 `pnpm progress` terminal reporter · T08 toolchain smoke test

### P02 — Shared core and i18n (P0) · deps: P01
T01 `packages/core` scaffold · T02 role/status code types · T03 UUIDv7 + permanent human IDs with Verhoeff
check digit · T04 Zod entity schemas · T05 date/age/IST/Indian-number utilities, relative-age quarter · T06
transliteration-aware name normalisation + similarity · T07 `packages/i18n` en/hi bundles + parity test ·
T08 unit tests

### P03 — Database, migrations, seeds (P0) · deps: P02
T01 Drizzle + PGlite/pg client factory · T02 identity/governance schema · T03 registry schema · T04
training/assessment/video schema · T05 competition/analytics/alerts/talent/coaching/gamification/narrative/
report/outbox/sync schema · T06 migrations + runner + test DB helper · T07 reference seed loader and data
files · T08 deterministic demo generator + reset · T09 DB tests

### P04 — API platform (P0) · deps: P03
T01 app factory, env config, DB plugin, health · T02 RFC 9457 errors, request IDs, logging · T03 auth (OTP,
password+OTP, JWT + rotating refresh, device binding, PIN) · T04 users/positions/roles + demo persona switch ·
T05 policy module (capability matrix from config, scope filters, relationships, field masking, break-glass)
· T06 hash-chained audit plugin + verifier · T07 OpenAPI 3.1 + Swagger UI + contract test · T08 rate limits,
idempotency keys, ETags · T09 config service with change log · T10 `packages/api-client` · T11 tests

### P05 — Web shell and Khel UI design system (P0) · deps: P04
T01 Vite/React/Tailwind + tokens (light/dark) · T02 base components · T03 data components (DataTable,
FilterBar, KPI tile, PercentileBar, StatusChip) · T04 ECharts wrapper + table view, trajectory, funnel,
interval plots · T05 app shell (role nav, global search, scope switcher, language toggle, notifications,
offline banner) · T06 auth screens + guards · T07 i18n + Noto fonts · T08 PWA + IndexedDB queue · T09 demo
watermark + persona switcher · T10 component/responsive tests

### P06 — Mobile shell and offline sync (P0) · deps: P04
T01 Expo scaffold + navigation · T02 theme + components + outdoor contrast mode · T03 OTP + PIN auth, secure
storage · T04 local SQLite repositories · T05 sync engine (outbox, push, pull, conflicts, backoff) · T06 API
sync module (scoped pull, idempotent push, tombstones) · T07 offline banner/sync state/i18n · T08 tests

### P07 — Registry and identity (P1) · deps: P04, P05, P06
T01 institutions + facilities + Facility Index · T02 athlete registration + permanent State Athlete ID · T03
coach registration + permanent Coach ID, qualifications, assignments · T04 squads, enrolments, transfers,
guardians · T05 consent capture/withdrawal + gating · T06 QR codes + bilingual ID cards · T07 duplicate
detection + merge/override · T08 bulk CSV/XLSX import with dry run · T09 filter-based athlete/coach search ·
T10 web screens · T11 mobile screens + QR scan · T12 tests

### P08 — Training log and voice entry (P1) · deps: P07
T01 sessions + load · T02 attendance + late-entry approval + edit history · T03 summaries + absence streaks ·
T04 injuries (medical notes field-level) · T05 wellness check-ins · T06 voice entry → draft log · T07 web
Today/attendance/session/load/injury · T08 mobile Today/roster/session/voice · T09 tests

### P09 — Assessments and test day (P1) · deps: P07
T01 versioned test library · T02 batteries + auto-resolution · T03 events, conditions, attempts, scoring
rules, method adjustment · T04 plausibility/outlier validation, append-only corrections · T05 exceptional
result hold + verification · T06 schedules, due/overdue · T07 printable score sheets + evidence photo · T08
web test library + test-day station · T09 mobile offline test-day + instant feedback · T10 tests

### P10 — Analytics engine and four performance metrics (P1) · deps: P08, P09
T01 LMS norms, percentiles, provisional labels, norm fitting · T02 conditional progress, RCI, composite · T03
status classification (versioned thresholds) · T04 Strength/Power, Speed, Endurance, Agility/Mobility
metric engine (config mappings, weights, formula, benchmarks, explanation) · T05 benchmarks, gaps,
time-to-target, focus-area rules · T06 maturity offset, relative age, maturity-adjusted percentiles · T07
data-quality checks + Institution DQ score · T08 analytics run job, recompute on correction, provenance · T09
analytics API + "How was this calculated?" · T10 golden-value + parity tests

### P11 — Athlete profile, dashboard, goals and roadmap (P1) · deps: P10
T01 athlete dashboard aggregate API · T02 goals + development roadmap API · T03 training + assessment history
API · T04 web athlete profile (status, 4 metric cards, metric detail with history/benchmark/trend/how
calculated, trajectory band, gaps, competitions, load, cases) · T05 web goals/roadmap · T06 mobile profile +
metrics · T07 tests

### P12 — Competitions and result extraction (P1/P2) · deps: P07
T01 calendar + proposals · T02 results + evidence + verification (single/bulk) · T03 bouts + Glicko-2 · T04
normalisation · T05 AI sheet extraction + athlete matching + reviewer confirmation · T06 web screens · T07
mobile entry · T08 tests

### P13 — Alerts, cases, interventions, notifications (P1) · deps: P10
T01 nine alert types from config rules · T02 routing, deadlines, one-open-case, snooze · T03 case state
machine + interventions + outcomes · T04 escalation job · T05 notifications (in-app, push, SMS, WhatsApp
adapters, quiet hours, digests, preferences, bilingual templates) · T06 usefulness ratings, precision,
threshold simulation · T07 web inbox + case panel · T08 mobile inbox + actions · T09 tests

### P14 — Talent pipeline, selection and trials (P2) · deps: P10
T01 talent signals + uncertainty + flags · T02 watchlist + evidence · T03 nominations + review actions +
escalation · T04 selection events, expiring panels, masked comparison, decisions · T05 trials + merit lists +
retention purge · T06 pool make-up fairness panel · T07 bilingual evidence-pack PDF · T08 web + mobile UI ·
T09 tests

### P15 — Coach development and coach dashboard (P1/P2) · deps: P10
T01 coach profile aggregate · T02 descriptive summary with 80% interval · T03 context-adjusted Coach
Development Index (hierarchical shrinkage, categories, influence check) · T04 notes, plans, requests,
feedback survey · T05 funnel data + anonymous self-position · T06 web coach dashboard/profile/review/search ·
T07 mobile own review · T08 tests (visibility rules)

### P16 — Gamification for athletes and coaches (P1) · deps: P10, P15
T01 badge/milestone rule engine (JSON criteria in config) · T02 personal records, levels, streaks · T03
leaderboards with category filters + fairness safeguards + transparent scoring · T04 record/benchmark
distance insights · T05 coach achievements, milestones, badges, leaderboard (D5) · T06 web gamification hub ·
T07 mobile gamification · T08 tests

### P17 — Dashboards, reports, facilities, data quality (P1) · deps: P11–P16
T01 aggregation API · T02 institution dashboard · T03 district + state dashboards (funnel, trends, pipeline,
RAQ, deadlines, map) · T04 facility monitoring · T05 data-quality workbench · T06 reports + schedules + PDF ·
T07 watermarked audited exports · T08 saved views · T09 mobile summaries · T10 tests

### P18 — AI narratives and video analysis (P2) · deps: P10, P17
T01 LLM adapter + pseudonymisation + grounding + fallback · T02 athlete summaries + approval · T03 report
narratives · T04 video jump height · T05 repetition counting · T06 sprint timing · T07 video assets,
consent, retention, access log, web review tool · T08 mobile capture path · T09 tests

### P19 — Athlete/guardian portal, privacy and administration (P1/P2) · deps: P07, P13, P16
T01 athlete portal · T02 guardian portal · T03 consent registry + data-principal requests · T04 grievances ·
T05 admin console (users/positions, master data, config, flags) · T06 audit viewer + integrity · T07 full
export + demo reset · T08 mobile portal · T09 tests

### P20 — Hardening, regression and final report (P0) · deps: all
T01 Playwright demo-story E2E · T02 responsive tests · T03 accessibility · T04 performance · T05 security
sweep · T06 offline/sync regression · T07 demo tour + presenter mode · T08 README/API/deployment docs · T09
final implementation report

**Original P01–P20 totals:** 20 phases · 181 tasks. The delivered P21 extension is recorded in
`implementation/PHASE_21.md` and `IMPLEMENTATION_PROGRESS.md` (21 phases / 192 delivered tasks).

### P22 — AI Selection Stress Test (P2) · deps: P04, P09, P10, P12, P14, P17–P19

Requested 2026-12-08. Detailed design, dependencies, API/data contracts, rollout and acceptance gates:
[Phase 22](implementation/PHASE_22.md). Implementation is in progress; the phase document records the
usable web workflow, validation checkpoint and remaining production-pilot work.

T01 Contracts/settings · T02 Event/panel authorization · T03 Schema/migrations and legacy scope handling ·
T04 Evidence projections/snapshots · T05 Approved rubrics · T06 Deterministic challenge engine ·
T07 Weight-sensitivity scenarios · T08 Structured AI writer with grounding/fallback · T09 Criteria extraction
with human confirmation · T10 Durable worker/API/client · T11 Responses/review/finalization · T12 Responsive
EN/HI web experience · T13 Masked export/retention · T14 Demo/evaluation · T15 Regression/performance ·
T16 Pilot/docs.

The feature challenges a provisional shortlist using masked, traceable evidence. AI interprets approved
criteria and explains supported findings; shared deterministic logic computes scores and scenarios.
Panels retain all selection decisions. Initial scope is responsive web, one existing event pool, advisory
review, and no automatic selection, notifications, demographic reweighting or offline panel-data cache.

The 16 tasks are now active in the progress tracker (22 phases / 208 total implementation tasks).

## 5. Definition of done (every task)
1. Code + tests merged on `main` with a Conventional Commit.
2. Unit/integration tests for the task pass; full regression suite passes; typecheck clean.
3. User-facing strings in English and Hindi.
4. No hardcoded business data (reviewed against AGENTS.md §3).
5. Phase checklist and `IMPLEMENTATION_PROGRESS.md` updated.

## Conversational competition roadmaps

[P24](implementation/PHASE_24.md) introduces the coach and athlete chat, event targets, recorded coach pairings, preparation calendar and working PDF.

## Camera drills and coach handovers

The [Phase 30 implementation plan](implementation/PHASE_30.md) covers custom camera drills, athlete handovers, presentation changes and verification for recording.

## Competition planning pilot

The post-P21 implementation is tracked under [P23](implementation/PHASE_23.md). The [strategic planning proposal](AI_SPORTS_INTELLIGENCE_IMPLEMENTATION_PLAN.md) describes the broader rollout and the separately gated forecast research. See the [pilot guide](docs/strategy-pilot.md) for the current supported workflow and release gates.

## Wearable intelligence pilot

The [wearable phase](implementation/PHASE_29.md) implements consented daily tracker analysis and source adapters. The [operator guide](docs/wearable-pilot.md) lists the simulator, live setup and verification steps. The [delivery plan](WEARABLE_INTELLIGENCE_IMPLEMENTATION_PLAN.md) records the remaining field and research gates.
