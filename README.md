<p align="center">
  <img src="apps/web/public/icon.svg" width="72" alt="">
</p>

<h1 align="center">Abhyudaya · अभ्युदय</h1>

<p align="center">
  <strong>Every rise, measured.</strong><br>
  Athlete development and coaching tools for the Uttar Pradesh Sports Directorate
</p>

<p align="center">
  <a href="https://abhyudaya-1.onrender.com/"><strong>Open the live demo</strong></a> ·
  <a href="docs/media/Abhyudaya-jury-walkthrough.mp4">Watch the walkthrough</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

A coach can describe a training session in Hinglish, check the attendance draft and see which athletes
need a follow-up. A district officer can ask what it would take to win four medals and get a plan
with eligible events, performance gaps, coaching assignments and retest dates.

Abhyudaya connects those decisions through one athlete record. The **web console** and **offline-first
mobile app** share the same scoring rules, with English and Hindi interfaces for staff and families.

## Try the demo

Open [Abhyudaya](https://abhyudaya-1.onrender.com/), select **Sign in**, then choose **Coach** under
**Demo personas**. If you see only the mobile number field, give the demo accounts a moment to load.
The demo uses synthetic records. You can try these examples without a camera, a microphone or a personal account.

| Try this | What to do | What to look for |
| --- | --- | --- |
| Score the same drill twice | Open **Camera drills** → **Load sample movement** → **Apply and score**. Under **Review and change movements**, increase the bottom hold from one second to two and score again. | The second push-up no longer counts. Replay it to see where the hold fell short. |
| Turn a sentence into attendance | Open **Training** → **Log session**, select a squad and type *60 minutes of endurance training, effort 7. Everyone was present.* Select **Fill the form**. | Check the duration, effort and roster. The assistant asks for missing details before you save. |
| Build a competition plan | Open **Competition coach** and ask *How can my squad win 4 medals?* Choose the district athletics preparation meet. | Compare verified results with reference marks, then inspect the practice calendar and download the roadmap PDF. |

[![The camera drill editor showing a simulated push-up, two counted repetitions and the one-second hold rule](docs/media/camera-drill.png)](https://abhyudaya-1.onrender.com/)

Use **Switch persona** in the profile menu to see the same programme from another role. The
**Directorate** dashboard shows trends across districts. A **Guardian** can follow a child's goals,
review achievements and manage consent. **Demo tour** walks through the main workflows.

## What happens after a session?

- **Athlete progress.** Test results feed four measures of performance — strength and power, speed,
  endurance, and agility and mobility. Open **How is this calculated?** to see the contributing tests,
  weights and reference norms. The system withholds a score when too little evidence is available.
- **Follow-up.** Missed assessments, repeated absences and declining performance can open cases.
  Staff record interventions and outcomes. A **Living Handover** gives the next coach dated notes on
  what worked and what to check next.
- **Talent and selection.** Coaches can nominate promising athletes. The
  [Selection Stress Test](docs/selection-stress-test.md) lets a panel check a masked shortlist for
  missing evidence, ties and comparable candidates who were left out.
- **Competition planning.** The [planning pilot](docs/strategy-pilot.md) checks entry and award limits
  before allocating targets. A roadmap describes how to prepare. Medal outcomes still depend on the field.
- **Daily activity.** The [fitness tracker pilot](docs/wearable-pilot.md) compares readings with each
  athlete's recent history and respects their sharing choices. The demo uses simulated readings.

## How it works

| Component | Responsibility |
| --- | --- |
| [Web](apps/web) | React 19 and Vite power an installable web app with an offline queue. MediaPipe tracks movement in the browser. |
| [Mobile](apps/mobile) | Expo and React Native store entries in SQLite and sync them when connectivity returns. |
| [API](apps/api) | Fastify serves both clients under `/api/v1`. Access depends on role, position, relationship and consent. |
| [Shared packages](packages) | [Core](packages/core) contains scoring and validation. The [typed client](packages/api-client) and [translations](packages/i18n) are shared across web and mobile. |
| [Database](packages/db) | Drizzle manages the schema and migrations for PostgreSQL and embedded PGlite. [Reference rules](packages/db/seeds/reference) and [synthetic records](packages/db/seeds/demo) are separate. |

**Where AI fits.** Models can draft session entries, suggest coaching cues and summarise verified facts.
Coaches review drafts, and selection panels make the final decisions. The shared TypeScript engine
[calculates scores](docs/methodology.md) even when a model is unavailable. Changes and sensitive
actions are recorded in a hash-chained audit log.

## Run locally

Use **Node.js 22+** and **pnpm 10.14.0**. The default setup uses embedded PostgreSQL through PGlite.
You can run the sample drill and explore the demo data without external AI keys.

```sh
git clone https://github.com/namanhere23/Abhyudaya.git
cd Abhyudaya
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:seed:demo
pnpm dev
```

In PowerShell, use `Copy-Item .env.example .env` for the copy step. The [example environment](.env.example)
enables demo personas. On a fresh database, `pnpm db:seed:demo` runs migrations, loads reference data
and creates synthetic athletes, squads and results.

Open the [web console](http://localhost:5173) or the [interactive API reference](http://localhost:4000/docs).
The [OpenAPI schema](http://localhost:4000/docs/json) is available as JSON.

### Run the mobile app

Keep the API running. In a second terminal, set `EXPO_PUBLIC_API_URL` to your computer's LAN address
so a phone on the same network can reach it. Replace the example IP with your own.

```sh
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000 pnpm --filter @khel/mobile start
```

Health Connect and live pose capture require a native development build.

### Checks and maintenance

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run Vitest across the workspace. |
| `pnpm exec playwright install chromium` | Install the browser for the first end-to-end run. |
| `pnpm test:e2e` | Run Playwright workflows against an isolated demo database. |
| `pnpm typecheck` and `pnpm lint` | Check TypeScript and ESLint. |
| `pnpm build` and `pnpm perf:bundle` | Build the workspaces and check the web bundle budget. |
| `pnpm db:migrate` and `pnpm db:seed` | Apply migrations and load reference data without adding demo people. |
| `pnpm db:reset-demo` | Delete and regenerate synthetic records. |
| `pnpm security:secrets` and `pnpm security:audit` | Check tracked files for secrets and audit production dependencies. |

For production, use PostgreSQL, disable demo mode and follow the [deployment guide](docs/deployment.md).
See the [architecture decisions](docs/adr), [API conventions](docs/api.md), [engineering guide](AGENTS.md)
and [implementation progress](IMPLEMENTATION_PROGRESS.md) for design choices, verification results and
remaining field work. The [product requirements](docs/PRD.md) and [implementation report](FINAL_REPORT.md)
cover the original scope and its delivery.
