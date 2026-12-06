# ADR-0001 — Single-language TypeScript stack

* **Status:** Accepted (2026-12-06)
* **Context:** The PRD (§19.1) proposes Django + DRF for the API and analytics, React for the web console
  and React Native for the coach app. The PRD also requires that instant feedback after a test (percentile,
  change, status) is computed **on the device, offline** (FR-ASM-06) and that the device and server agree
  to within 0.1 percentile point on 10,000 cases (FR-ANL-01). The build machine has no Docker or
  PostgreSQL service. Several AI agents will build modules in parallel.
* **Decision:** Use TypeScript end to end.
  * `apps/api`: Fastify 5 + Zod 4 + Drizzle ORM; OpenAPI 3.1 from route schemas.
  * `packages/core`: all analytics, metric scoring, gamification rules and validation as pure functions,
    imported by API, web and mobile. Device/server parity is then guaranteed by construction and tested.
  * Database: PostgreSQL 16 in production; **PGlite** (Postgres compiled to WASM) for development, tests and
    the offline laptop demo (PRD §13.8). Same SQL, same migrations.
  * Web: React 19 + Vite + Tailwind 4 + Radix + ECharts + TanStack (as in the PRD).
  * Mobile: Expo / React Native (as in the PRD) with expo-sqlite.
* **Consequences:**
  * + One language, one test runner (Vitest), shared schemas: fewer duplicate implementations.
  * + Zero-install database for every developer and CI job.
  * − Hierarchical Bayesian coach model is implemented as empirical-Bayes partial pooling in TS rather than
    PyMC. Statisticians can still validate the outputs in R/Python from exported data.
  * − Celery is replaced by an in-process job scheduler (`apps/api/src/jobs`) backed by the `outbox` table;
    for production scale a separate worker process runs the same job code (`pnpm --filter @khel/api worker`).
