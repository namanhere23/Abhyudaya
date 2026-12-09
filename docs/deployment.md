# Deployment guide

Abhyudaya runs as one API process (Node 22), a static web build served by any web server or CDN, a
PostgreSQL 16 database, and the mobile app distributed through the stores. This guide covers a production
installation; for development see the [README](../README.md).

## 1. Database

Create a PostgreSQL 16 database and a role that owns it:

```sql
create role khel login password '…';
create database khel owner khel;
```

Then, from a checkout of the release with dependencies installed (`pnpm install --frozen-lockfile`):

```sh
export DATABASE_URL=postgres://khel:…@db-host:5432/khel
pnpm db:migrate     # applies packages/db/migrations in order; safe to run on every release
pnpm db:seed        # reference data (sports, tests, norms, metrics, rules, badges, access matrix)
```

For an installation that previously ran either the competition planner or the selection-review release,
use the same `pnpm db:migrate` command. Both releases assigned different changes to migration 0007.
The wearable and match-analysis releases also shared number 0016. The combined journal lists match analysis at 0021 and preserves the original SQL and timestamps for both branches. The runner checks each recorded
timestamp, applies missing changes in order and retains existing rows.

Re-running `db:seed` is safe. Rules an administrator edits (configuration values, metric weights, alert
rules, badges, leaderboards, KPIs) are only inserted when missing, so their edits are kept. Lookup lists (geography,
sports, tests and batteries, metric definitions, reason codes and the role-capability matrix) are refreshed
to the release's values. Never run `pnpm db:seed:demo` against production: the demo seed creates
synthetic people. Migrations are
forward-only; take a backup before each release (`pg_dump -Fc`). Point-in-time recovery (WAL archiving)
is recommended for the RPO in the PRD.

On a dedicated demo deployment, `pnpm db:seed:demo` applies migrations and refreshes reference data on
every run. It loads synthetic records on the first run. On redeploy it keeps existing records and fills missing tracker readings for eligible synthetic athletes while respecting their sharing choices. Use
`pnpm db:reset-demo` only when you intend to wipe and regenerate the synthetic records.

**Portable export and restore (FR-INT-06).** *Administration → Full export* gives every table as CSV in a
zip with a manifest of columns, types and sequence positions. `pnpm db:restore <export.zip>` loads it into a
clean instance: one whose `DATABASE_URL` points at an empty database (do not run `db:seed` first). The
restore runs in one transaction, keeps the audit hash chain intact and continues the State Athlete and Coach
ID numbers from where the source stood. It suspends foreign keys while loading, which needs a database
superuser on PostgreSQL. Passwords, PINs and device secrets are never exported: officials set a new password
and devices sign in again with an SMS code. `pg_dump` remains the backup for disaster recovery; the export
is for moving to another host or vendor.

## 2. Environment

The API reads configuration only from environment variables (see `.env.example`). It refuses to start in
production with unsafe values.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` (turns on HSTS and the checks below) |
| `DATABASE_URL` | the PostgreSQL URL above (empty would mean the embedded development database) |
| `PORT`, `HOST` | where the API listens, e.g. `4000`, `0.0.0.0` |
| `JWT_SECRET` | 32+ random characters; refused if it contains `change-me` |
| `QR_SIGNING_SECRET` | random; signs athlete ID-card QR codes. Refused if it contains `change-me` or `dev-only` |
| `QR_WEB_ORIGIN` | Public web origin printed on athlete and coach cards. Defaults to `https://abhyudaya-1.onrender.com`. Generate cards from the deployed registry so their signatures match its signing key. |
| `FIELD_ENCRYPTION_KEY` | 64 hex characters (32 bytes). Reserved for field-level encryption of sensitive columns, which is **not implemented yet**: today medical notes, minors' contacts and coach development data are protected by access rules, masking and the audit log, and at rest by the database's own disk encryption. Set it now so it is in place when encryption lands; keep a secure copy |
| `FILE_STORAGE_DIR` | required; a persistent volume for evidence photos, score sheets and video |
| `DEMO_MODE` | `false`; the API refuses to start with it on in production |
| `CORS_ORIGINS` | the web console's origin, e.g. `https://abhyudaya.up.gov.in` |
| `RATE_LIMIT_MAX` | requests per minute per user (default 600) |
| `LOG_LEVEL` | `info` |
| `META_API_KEY`, `META_COACHING_MODEL` | Server-only credential for Meta features. The coaching model defaults to `muse-spark-1.3` and processes reviewed session transcripts and push-up coaching requests. |
| `META_TRANSCRIPTION_MODEL` | Audio-capable Meta model for web session dictation. Defaults to `muse-spark-1.2`. Ending a recording sends up to 30 seconds of audio through the API to Meta. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional for narratives and score-sheet extraction. |
| `SMS_PROVIDER=http`, `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` | SMS through a DLT-registered HTTP gateway (sign-in OTPs, escalations). Each SMS template code needs its DLT content-template ID in the `messaging.sms_dlt_templates` setting, or it is not sent |
| `WHATSAPP_PROVIDER=cloud`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_BASE` | WhatsApp Cloud API. Only templates listed in `messaging.whatsapp_templates` (code → approved name) are sent |
| `EMAIL_PROVIDER=smtp`, `SMTP_URL`, `EMAIL_FROM` | scheduled reports by email through the department's SMTP relay |
| `PUSH_PROVIDER=expo`, `EXPO_PUSH_ACCESS_TOKEN` | push notifications through Expo |
| `OTP_PROVIDER=twilio_verify`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | sign-in codes and the officials' second step through Twilio Verify, which generates, sends and checks the code (the API keeps only attempts, expiry and single use). Account SID (`AC…`) and Auth Token are on the Twilio console home page; create the Verify service (`VA…`) under **Verify → Services**. Without DLT registration Twilio uses its international route; trial accounts reach verified numbers only. Demo people keep on-screen codes because their numbers are synthetic. Guardian consent codes still go through `SMS_PROVIDER`. Default `local`: the API makes the code and sends it by SMS |

On the web session form, **Fill the form** sends the coach's reviewed transcript and the configured training vocabulary to Meta when a key is configured. The API matches names against the squad locally. Coaches can also type or use on-device Whisper. If Meta drafting is unavailable, the form identifies the rules-based draft. **Save session** records the coach's reviewed form.

With a provider left at `memory` nothing is sent on that channel; the API logs a warning at start-up in
production. The API refuses to start when a provider is chosen without its credentials.

For first-time on-device dictation, the coach's browser downloads the pinned multilingual Whisper Tiny model from Hugging Face and its WebAssembly runtime from jsDelivr. Use HTTPS or localhost to allow microphone capture. The worker processes the recording on the coach's device. **Fill the form** submits the editable transcript to the training API.

Keep secrets in the hosting platform's secret store. `.env` files are for development and are never
committed (`pnpm security:secrets` checks the tracked files).

## 3. API

### Push-up Breakthrough Coach

Apply migration `0009_push_up_experiments` and load the `video.breakthrough_comparison` and `video.push_up_alignment` reference settings with the database commands above. The coach can create a baseline from a new analysis or reanalyse an earlier retained clip. Set-level totals from older analyses cannot reconstruct individual attempts.

The API sends the configured Meta model a shortlist of eligible cues, supporting attempt numbers and de-identified summaries from this athlete's earlier sets. It validates the returned cue and rep references and labels a rules-based selection when the provider is unavailable. The coach approves the cue before the follow-up. Keep both recordings with a review reason to enable replay. The replay endpoint checks current consent, athlete access, challenge membership and retention before serving either file.

The web console plays the synchronized footage. Web and mobile read the English or Hindi captions aloud using an installed device voice. Release a new native build with `expo-speech` for mobile voice support. For a smoke test, approve a cue, record another set, open **Compare each attempt**, then open **Breakthrough Replay**. Also check an obscured target rep gives an inconclusive result.

```sh
pnpm --filter @khel/api start     # runs src/server.ts with tsx
```

Run it under a process manager (systemd, a container orchestrator) that restarts it, behind a reverse
proxy that terminates TLS. The API trusts `X-Forwarded-*` headers from that proxy. Health check:
`GET /api/v1/health`. The OpenAPI document is served at `/docs`. Restrict it at the proxy if it should
not be public.

**One instance runs the background jobs.** The job scheduler (outbox delivery, the nightly analytics run,
alert escalation, talent, coach reviews, gamification, scheduled reports) runs inside the API process. Run
a single API instance, or, when scaling out, make sure only one instance runs the scheduler. The current
build has no switch for this; see the final report's remaining work. Rate limits and the two-minute cache
of state and division dashboards are per process.

## 4. Web console

```sh
VITE_API_URL=https://api.abhyudaya.up.gov.in pnpm --filter @khel/web build
pnpm perf:bundle   # optional: checks the first load is within 250 KB gzipped
```

Serve `apps/web/dist` as static files with a fallback to `index.html` for client-side routes. Cache
`/assets/*` for a long time (file names carry content hashes). Serve `index.html`, `sw.js` and
`manifest.webmanifest` with `no-cache` so a new version is picked up. The service worker shows the update
prompt; it never reloads mid-task.

## 5. Mobile app

Set `EXPO_PUBLIC_API_URL` to the API's public URL and build with EAS (add an `eas.json` build profile, then
`eas build -p android`). Android is
the primary target (PRD §16). The app keeps its own offline database and syncs with the same API.

## 6. After installation

1. Sign in with the first MIS administrator account. Create it with the user-management screen of a
   staging copy, or insert it in the database as part of the hand-over.
2. Review the reference data in **Master data** and **Thresholds and rules**: tests, norms, metric weights,
   benchmarks, alert rules and badges are defaults. The technical committee confirms them.
3. Load institutions, coaches and athletes with the registry's CSV import.
4. Check that `pnpm security:audit` has nothing new since the release notes.

## 7. Upgrades

Back up the database, deploy the new code, run `pnpm db:migrate` (and `pnpm db:seed` to add new reference
rows), restart the API, then publish the web build. Older web clients keep working while the update prompt
is shown, because the API is versioned under `/api/v1`.
