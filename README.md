# Khel Pragati

AI athlete and coach performance monitoring for the Uttar Pradesh Sports Directorate. Coaches log sessions
and test days, analytics turn the results into four performance metrics and a progress status for each
athlete, alerts open cases when progress stalls, and officers see their district, division or the state
in dashboards. Athletes and families follow progress in a portal, in English or Hindi.

The product baseline is [docs/PRD.md](docs/PRD.md); this repository implements the MVP and Release 2.
What was built and how it was tested is in [FINAL_REPORT.md](FINAL_REPORT.md).

## Architecture

```
apps/web     React 19 + Vite web console for every role; responsive, installable (PWA), works offline
apps/mobile  Expo (React Native) app; offline-first store on the device, push/pull sync
      └──────────── packages/api-client (typed client shared by web and mobile) ────────────┐
apps/api     Fastify 5 REST API at /api/v1: ONE backend for web and mobile                    │
packages/core   pure TypeScript domain logic: schemas, IDs, the analytics engine, scoring, rules
packages/db     Drizzle schema, SQL migrations, reference seeds (rules, tests, norms) and demo seeds
packages/i18n   English and Hindi strings for web and mobile
e2e             Playwright end-to-end, responsive, accessibility and performance suites
```

* **One backend** serves the web console and the app; both use the same typed client.
* **One analytics implementation** in `packages/core`, so the device (offline) and the server give the same
  numbers.
* **No hardcoded rules.** Thresholds, weights, benchmarks, alert rules, badges and leaderboards are rows
  in the database, seeded from `packages/db/seeds/reference` and editable in the admin console. Synthetic
  people exist only in `packages/db/seeds/demo`.
* PostgreSQL 16 in production; PGlite (embedded Postgres) for development and tests, so nothing needs to be
  installed to start.

Decisions are recorded in [docs/adr](docs/adr); the analytics method is in
[docs/methodology.md](docs/methodology.md); engineering rules for contributors are in [AGENTS.md](AGENTS.md).

## Getting started

Requires Node 22+ and pnpm 10.

```sh
pnpm install
cp .env.example .env        # development defaults; DEMO_MODE=true turns on the demo personas
pnpm db:migrate             # creates the embedded database at .data/pglite
pnpm db:seed                # reference data: sports, tests, norms, metrics, rules, badges
pnpm db:seed:demo           # synthetic demo data: districts, institutions, athletes, coaches, history
pnpm dev                    # API on :4000, web on :5173
```

Open <http://localhost:5173>. In demo mode the sign-in page lists personas (coach, institution head,
district officer, directorate, MIS administrator, athlete, guardian); the profile menu has **Demo tour**,
**Switch persona** and **Presenter mode**. The tour walks through the eight demo stories, signing in as the
right person for each. To start again, the MIS administrator resets the demo data from the Data export page.

Mobile app: `EXPO_PUBLIC_API_URL=http://<your-computer's-LAN-IP>:4000 pnpm --filter @khel/mobile start`, then
open it in Expo Go or a development build.

The API reference (OpenAPI 3.1) is served by the running API at <http://localhost:4000/docs>
(JSON at `/docs/json`); conventions are in [docs/api.md](docs/api.md).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | API and web in watch mode |
| `pnpm test` | every unit, database, API and component suite (Vitest) |
| `pnpm test:e2e` | Playwright: reseeds a demo database, starts the API and web, plays the stories |
| `pnpm typecheck` / `pnpm lint` | TypeScript and ESLint over every workspace |
| `pnpm build` | production builds |
| `pnpm db:migrate` / `db:seed` / `db:seed:demo` / `db:reset-demo` | database set-up; `db:reset-demo` wipes only the synthetic data |
| `pnpm perf:bundle` | builds the web app and checks the first load against its 250 KB gzipped budget |
| `pnpm security:secrets` | scans the tracked files for secrets |
| `pnpm security:audit` | production dependency audit |
| `pnpm progress` | prints the implementation progress line |

Set `DATABASE_URL=postgres://…` to use PostgreSQL instead of the embedded database. Deployment is described
in [docs/deployment.md](docs/deployment.md).
