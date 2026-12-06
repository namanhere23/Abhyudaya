# AGENTS.md — Khel Pragati engineering guide for AI coding agents

Khel Pragati is the AI athlete and coach performance-monitoring platform for the Uttar Pradesh Sports
Directorate. The product baseline is `docs/PRD.md`
(referred to as "the PRD"). The current scope is **all MVP + Release 2 features** plus the additional
requirements recorded in `IMPLEMENTATION_PLAN.md`.

Read this file fully before changing anything. Then read `IMPLEMENTATION_PROGRESS.md` to learn the current
state and the phase document (`implementation/PHASE_XX.md`) for the work you are doing.

---

## 1. Architecture at a glance

```
            ┌──────────────────────┐      ┌──────────────────────┐
            │ apps/web (React/Vite)│      │ apps/mobile (Expo RN)│
            │ responsive + PWA     │      │ offline-first SQLite │
            └──────────┬───────────┘      └──────────┬───────────┘
                       │  packages/api-client (typed, shared)  │
                       └──────────────┬────────────────────────┘
                                      │ REST /api/v1 (OpenAPI 3.1)
                          ┌───────────▼────────────┐
                          │ apps/api (Fastify 5)   │  ONE backend for web and mobile
                          │ modules + policy + jobs│
                          └───────────┬────────────┘
                                      │ Drizzle ORM
                          ┌───────────▼────────────┐
                          │ PostgreSQL (prod)      │
                          │ PGlite (dev / tests)   │
                          └────────────────────────┘
   packages/core  → pure TypeScript domain logic shared by API, web and mobile
                    (schemas, IDs, analytics engine, metric scoring, gamification rules)
   packages/i18n  → English and Hindi strings shared by web and mobile
```

* **One backend.** `apps/api` serves both the web console and the mobile app. Never create a second API.
* **One analytics implementation.** All scoring maths lives in `packages/core` so the device (offline) and
  the server produce identical numbers (PRD FR-ANL-01, FR-ASM-06).
* **Modular monolith.** The API is split into modules mirroring PRD §9.3. A module owns its tables and
  exposes a service; other modules call the service, never its tables.

### Technology decisions (see `docs/adr/0001-stack.md`)

| Layer | Choice |
| --- | --- |
| Language | TypeScript everywhere (strict) |
| Monorepo | pnpm workspaces |
| API | Fastify 5, Zod 4 validation, `@fastify/swagger` OpenAPI 3.1 |
| Database | PostgreSQL 16 in production; PGlite (embedded Postgres, WASM) for dev and tests |
| ORM / migrations | Drizzle ORM + drizzle-kit SQL migrations (checked in under `packages/db/migrations`) |
| Web | React 19, Vite, Tailwind CSS 4, Radix primitives, TanStack Query/Table, ECharts, i18next, PWA |
| Mobile | Expo (React Native) + expo-sqlite offline store + push/pull sync against the same API |
| Tests | Vitest (unit, API, DB, component), Testing Library, Playwright (E2E, responsive) |
| AI | Anthropic Claude API (narratives, sheet extraction, voice parsing) behind adapters with deterministic fallbacks; MediaPipe Pose in the browser for video measurement |

The PRD proposed Django; the ADR records why a single-language TypeScript stack was chosen (shared offline
analytics between device and server, shared validation, one toolchain for agents).

---

## 2. Repository layout

```
/
├── AGENTS.md                      ← this file
├── IMPLEMENTATION_PLAN.md         ← master plan (phases, dependencies, tasks)
├── IMPLEMENTATION_PROGRESS.md     ← living progress log (update after every task)
├── implementation/PHASE_XX.md     ← one document per phase
├── docs/                          ← PRD copy, ADRs, API notes, demo script
├── apps/
│   ├── api/                       ← Fastify REST API
│   │   └── src/
│   │       ├── app.ts             ← buildApp(): registers plugins + modules
│   │       ├── server.ts          ← entry point
│   │       ├── plugins/           ← auth, db, errors, audit, openapi, rate limits
│   │       ├── policy/            ← central RBAC + scope + relationship + consent checks
│   │       ├── jobs/              ← background jobs (analytics run, escalation, reports)
│   │       ├── adapters/          ← SMS, WhatsApp, push, LLM, storage (interfaces + fakes)
│   │       └── modules/<module>/  ← routes.ts, service.ts, schemas.ts, *.test.ts
│   ├── web/                       ← React web console (all roles), responsive + PWA
│   │   └── src/{app,components,features/<module>,lib,styles}
│   └── mobile/                    ← Expo app
│       └── src/{screens,components,offline,sync,lib}
├── packages/
│   ├── core/                      ← domain types, zod schemas, ids, analytics, gamification
│   ├── db/                        ← drizzle schema, migrations, client factory, seeds
│   │   └── seeds/{reference,demo}/  ← reference = master data defaults; demo = synthetic, resettable
│   ├── api-client/                ← typed HTTP client used by web and mobile
│   └── i18n/                      ← en.json, hi.json + helpers
└── e2e/                           ← Playwright end-to-end and responsive tests
```

Module codes (PRD §9.3) map to API modules:

| Code | API module folder | Owns tables prefixed |
| --- | --- | --- |
| identity | `modules/auth`, `modules/users` | `users`, `positions`, `sessions_auth`, `otp_codes`, `devices` |
| REG | `modules/registry` | `athletes`, `persons`, `guardians`, `institutions`, `facilities`, `coaches`, `squads`, `enrolments`, `consents` |
| TRN | `modules/training` | `training_sessions`, `attendance`, `injuries`, `wellness_checkins` |
| ASM | `modules/assessment` | `tests`, `test_versions`, `batteries`, `assessment_events`, `results` |
| VID | `modules/video` | `video_assets`, `video_analyses` |
| CMP | `modules/competition` | `competitions`, `competition_results`, `bouts`, `ratings`, `extraction_jobs` |
| ANL | `modules/analytics` | `norm_tables`, `derived_scores`, `progress_status`, `metric_scores`, `benchmarks` |
| ALR | `modules/alerts` | `alert_rules`, `alerts`, `cases`, `interventions`, `notifications` |
| TAL | `modules/talent` | `talent_signals`, `nominations`, `watchlist_actions`, `selection_events`, `trials` |
| COA | `modules/coaching` | `coach_summaries`, `coach_notes`, `development_plans`, `coach_requests`, `feedback_surveys` |
| GAM | `modules/gamification` | `badge_definitions`, `awards`, `personal_records`, `leaderboard_definitions`, `streaks` |
| DSH | `modules/dashboards`, `modules/reports` | `saved_views`, `report_jobs` |
| NAR | `modules/narratives` | `narratives` |
| ATH | `modules/portal` | (reads via services) |
| ADM | `modules/admin`, `modules/governance` | `config_settings`, `audit_events`, `grievances`, `dpr_requests`, `dq_issues` |
| INT | `modules/integrations`, `modules/sync` | `outbox`, `message_log`, `sync_log` |

---

## 3. Coding standards

### General
* TypeScript `strict: true`. No `any` unless commented with the reason. Prefer `unknown` + narrowing.
* Small, single-purpose files (aim < 300 lines). Pure functions for business rules; side effects at the edges.
* Names: `camelCase` variables/functions, `PascalCase` types/components, `SCREAMING_SNAKE` constants,
  `kebab-case` file names except React components (`PascalCase.tsx`). Database: `snake_case` tables and columns.
* No duplicated logic: if web and mobile need it, it belongs in `packages/core`, `packages/api-client` or
  `packages/i18n`.
* Errors: the API returns RFC 9457 problem details (`type`, `title`, `status`, `detail`, `errorId`).
  Throw `AppError` subclasses from services; never leak stack traces.
* Validate **every** API input (body, params, query) with Zod schemas from `packages/core` where shared.
* All user-facing text goes through i18n keys (`t('athlete.status.onTrack')`) in both English and Hindi.
* Dates: store ISO 8601 UTC; display DD-MM-YYYY in IST. Numbers use Indian grouping.

### No hardcoding (mandatory)
Never hardcode athletes, coaches, institutions, sports, tests, assessment records, benchmarks, records,
thresholds, score weights, badge criteria, leaderboard entries or business rules in application code.
* Business rules and thresholds live in DB tables (`config_settings`, `metric_definitions`,
  `metric_test_mappings`, `benchmarks`, `alert_rules`, `badge_definitions`, `leaderboard_definitions`, …)
  and are read through the config service, which caches and versions them.
* Defaults for those tables ship as **reference seed** files under `packages/db/seeds/reference/` (data, not
  code) and are editable in the admin console.
* Synthetic people and records exist **only** in `packages/db/seeds/demo/` and can be wiped with
  `pnpm db:reset-demo`. Production never loads the demo seed.
* Unit tests may build fixtures inline; that is not hardcoding.

### Security and access control
* Every route declares `config: { permission: '<capability>' }`. The policy plugin enforces role → capability,
  scope (state/division/district/institution/squad), relationship (coach→own squads, guardian→own child)
  and consent purpose. Data queries must be filtered through `policy.scopeFilter(user, entity)`.
* Sensitive fields (medical notes, minors' contacts, coach development data) use field-level rules.
* Every create/update/delete/export and every sensitive view writes a hash-chained audit event.
* Secrets come from environment variables only (`.env`, never committed). See `.env.example`.

### Database conventions
* Primary keys are UUID v7 (generated client-side for offline records). Human IDs (State Athlete ID,
  Coach ID) are separate, permanent, never reused, with a check digit.
* Every table has `created_at`, `updated_at`; mutable registry tables also have `version` (optimistic
  concurrency) and `deleted_at` (soft delete tombstones for sync).
* Measurements (`results`, `competition_results`) are append-only; corrections create a new row with
  `supersedes_id`.
* Effective dating (`valid_from`, `valid_to`) on enrolments, assignments, benchmarks, norms, metric configs.
* Every schema change is a drizzle-kit migration committed under `packages/db/migrations`. Never edit an
  applied migration; add a new one.

---

## 4. Testing requirements (mandatory every phase)

| Layer | Tool | Location |
| --- | --- | --- |
| Unit (pure logic) | Vitest | `packages/*/src/**/*.test.ts` |
| Database | Vitest + PGlite (fresh migrated DB per suite) | `packages/db/src/**/*.test.ts` |
| API / integration | Vitest + `app.inject()` against PGlite | `apps/api/src/modules/**/*.test.ts` |
| Auth / authorization | Vitest, one test per role × capability rule | `apps/api/src/policy/*.test.ts` |
| Web components | Vitest + Testing Library (jsdom) | `apps/web/src/**/*.test.tsx` |
| Mobile logic / sync | Vitest (pure) + jest-expo where native needed | `apps/mobile/src/**/*.test.ts` |
| E2E + responsive | Playwright (desktop, tablet, phone viewports) | `e2e/*.spec.ts` |

Commands:
```
pnpm test            # all unit/integration suites in every workspace
pnpm test:e2e        # Playwright (starts API + web on PGlite demo data)
pnpm typecheck       # tsc --noEmit everywhere
pnpm lint
```
A phase is **complete only when** its tests pass, `pnpm typecheck` is clean and regression suites from
earlier phases still pass. Record the numbers in `IMPLEMENTATION_PROGRESS.md`.

---

## 5. Development workflow

1. Read `IMPLEMENTATION_PROGRESS.md` → pick the active phase → read `implementation/PHASE_XX.md`.
2. Mark the task **In progress** in the progress file before you start.
3. Write tests alongside code (test-first for analytics and rules).
4. Run the phase's tests, then the full suite. Fix failures; never mark failing work done.
5. Update the phase checklist and `IMPLEMENTATION_PROGRESS.md` (status, counts, test results, issues).
6. Commit with Conventional Commits, scoped by module, e.g.
   `feat(registry): issue permanent State Athlete IDs with check digit`.
   One logical change per commit; every phase ends with a `docs(progress): complete phase NN` commit.
7. Print a progress line in the terminal after each task:
   `[Khel Pragati] Phase 07/20 · tasks 112/260 (43%) · tests 412 passed / 0 failed`.

### Parallel work rules
* Phases list their **owned paths**. Two agents must never edit the same owned path concurrently.
* Shared files (`packages/db/src/schema/index.ts`, `apps/api/src/app.ts`, `apps/web/src/app/routes.tsx`,
  `apps/mobile/src/navigation.tsx`, i18n JSON) are append-only registration points: add your line, do not
  reorder others.
* Migrations are generated serially: rebase, regenerate, then commit.

### Running locally
```
pnpm install
pnpm db:migrate         # applies migrations (PGlite at .data/pglite by default)
pnpm db:seed            # reference data (sports, tests, metrics, rules, badges)
pnpm db:seed:demo       # synthetic demo data (6 districts, institutions, athletes, coaches, history)
pnpm dev                # API :4000, web :5173
pnpm --filter @khel/mobile start   # Expo app (set EXPO_PUBLIC_API_URL)
```
Set `DATABASE_URL=postgres://…` to use a real PostgreSQL instead of PGlite.
