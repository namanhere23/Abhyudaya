# Phase 21 — PRD gap closure (high-priority missing features)

> **For agentic workers:** implement task by task (superpowers:executing-plans). Steps use `- [x]`.

**Priority:** P0 (Must items first, then Release 2 Shoulds) · **Depends on:** P01–P20
**Goal:** Build the PRD features a gap review (2026-12-08) found missing or not working, without changing
the behaviour of anything already built.
**Architecture:** Every task extends an existing module through its service and routes; new rules and
thresholds go into `config_settings` reference seed (AGENTS.md "no hardcoding"). Schema changes, if any, are
new drizzle-kit migrations.
**Tech stack:** as AGENTS.md §1. One new dependency: `nodemailer` (SMTP, T02).
**Spec:** `docs/PRD.md` §11 (requirement IDs per task), §12 (NFRs).

**Owned paths:** `apps/api/src/{jobs,adapters}/**`, `apps/api/src/modules/{admin,registry,training,alerts,portal}/**`,
`apps/web/src/features/{training,video,alerts,portal,registry}/**`, `apps/web/src/lib/session.tsx`,
`apps/mobile/src/screens/RecordSessionScreen.tsx`, `packages/core/src/{alerts,training}/**`,
reference seeds (append only).

## Global constraints

* All user-facing text through i18n keys in **both** `en.json` and `hi.json` (the parity test fails otherwise).
* Every route declares `config: { permission }`; every write is audited; data queries go through the policy.
* Thresholds, intervals, template maps and limits are config keys in `packages/db/seeds/reference/config.json`.
* Dates stored ISO UTC; IST for calendar days (`istToday`). Measurements append-only.
* `pnpm test`, `pnpm typecheck` and `pnpm lint` must stay green after every task (baseline: 757 tests).
* Commits: Conventional Commits scoped by module, one per task, ending with the attribution trailer.

## Review focus

1. **A provider outage must not lose messages:** an adapter that throws leaves the notification `failed` with
   the error in `message_log`; it never crashes the scheduler tick (T02 test: HTTP 500 → `failed:http_500`).
2. **Imports of past results outside the user's scope or for athletes without consent** are row errors in
   the dry run, never silent skips or 500s (T04 tests).
3. **Restoring into a database that already holds data** must refuse, not merge (T05 test).
4. **A correction approved after the record changed** (version moved on) must fail cleanly with 412/409, not
   overwrite (T07 test).
5. **Small cells in "what works"** (fewer than the configured minimum) must be suppressed, so no single
   athlete's case is identifiable (T09 test).

---

### Task 01: Daily audit-chain integrity check (FR-ADM-03, Must)

**Files:**
- Create: `apps/api/src/jobs/audit-check.ts`, `apps/api/src/jobs/audit-check.test.ts`
- Modify: `apps/api/src/jobs/scheduler.ts` (new optional `extras` constructor argument), `apps/api/src/server.ts`,
  `packages/db/seeds/reference/config.json` (`audit.integrity_check`), i18n `notify.audit_chain_broken.*`

**Interfaces:**
- Produces: `class AuditCheckJob { constructor(db, config, audit: AuditService, notifications: NotificationService); run(now?: Date): Promise<AuditVerification & { ran: boolean }> }`
  — runs at most once per IST day after `audit.integrity_check.hourIst`; records the outcome as an audit
  event `audit.integrity_checked` (details `{ ok, checked, brokenAtSeq }`); when `ok` is false, notifies
  every active holder of the roles in `audit.integrity_check.notifyRoles` (default `["mis_admin","directorate"]`).
- Produces: `Scheduler` gains an optional last constructor argument `extras?: SchedulerExtras` where
  `interface SchedulerExtras { auditCheck?: AuditCheckJob; guardianSummary?: GuardianSummaryJob }`.

- [x] Test `runs once a day and records the result in the audit log`: `run(at 03:00 IST)` → `ran: true, ok: true`; second `run` same day → `ran: false`; last audit event action `audit.integrity_checked`.
- [x] Test `a tampered event alerts the admins`: `update audit_events set details = '{"x":1}' where seq = 5` → `run` → `ok: false, brokenAtSeq: 5`; an in-app notification `audit_chain_broken` exists for a `mis_admin` user.
- [x] Implement; wire into `Scheduler.tick` (own try/catch) and `server.ts`.
- [x] Run `pnpm vitest run apps/api/src/jobs` → PASS. Commit `feat(admin): verify the audit chain every day and alert admins on a break`.

### Task 02: Production messaging adapters (FR-INT-01, FR-INT-02, FR-ALR-06, FR-DSH-04, Must)

**Files:**
- Create: `apps/api/src/adapters/sms-http.ts`, `apps/api/src/adapters/whatsapp/cloud.ts`, `apps/api/src/adapters/email-smtp.ts`,
  `apps/api/src/adapters/from-env.ts`, `apps/api/src/adapters/providers.test.ts`
- Modify: `apps/api/src/env.ts` (new vars), `apps/api/src/server.ts` (`adapters: createAdaptersFromEnv(env, log)`),
  `.env.example`, `docs/deployment.md`, `packages/db/seeds/reference/config.json`
  (`messaging.sms_dlt_templates`, `messaging.whatsapp_templates`)

**Interfaces:**
- Env: `SMS_PROVIDER: 'memory' | 'http'` (default memory), `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`;
  `WHATSAPP_PROVIDER: 'memory' | 'cloud'`, `WHATSAPP_API_BASE` (default `https://graph.facebook.com/v21.0`),
  `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`; `EMAIL_PROVIDER: 'memory' | 'smtp'`, `SMTP_URL`, `EMAIL_FROM`.
  Production refuses `http`/`cloud`/`smtp` with a missing credential (startup error naming the variable).
- `class HttpSmsAdapter implements SmsAdapter` (name `http`): `constructor(fetch, { url, apiKey, senderId }, templates: () => Promise<Record<string,string>>)`;
  POST JSON `{ sender, to: '91'+10 digits, templateId, text }` with `Authorization: Bearer`; non-2xx throws `http_<status>`;
  a template with no DLT id throws `no_dlt_template:<template>` (DLT rule: unregistered text is not sent).
- `class CloudWhatsAppAdapter implements WhatsAppAdapter` (name `whatsapp_cloud`): template name from
  `messaging.whatsapp_templates[template]`, missing → throws `template_not_approved:<template>`; POST
  `{ messaging_product:'whatsapp', to, type:'template', template:{ name, language:{ code: lang }, components:[{ type:'body', parameters: params.map(text) }] } }`;
  returns `{ ref: messages[0].id }`.
- `class SmtpEmailAdapter implements EmailAdapter` (name `smtp`) over nodemailer `createTransport(SMTP_URL)`.
- `createAdaptersFromEnv(env: Env, log, config: () => ConfigService): Adapters` — the template maps are read
  through the config service at send time (so admins can edit them).

- [x] Tests with a fake `fetch`: SMS body/headers exact; HTTP 500 → throws `http_500`; missing DLT id throws; WhatsApp payload exact, `ref` returned; unapproved template throws; `loadEnv` in production with `SMS_PROVIDER=http` and no key throws naming `SMS_API_KEY`; dispatch through `NotificationService` with a failing adapter marks the row `failed` and logs `failed:http_500`.
- [x] Implement, wire into `server.ts` (tests keep using memory adapters through the harness).
- [x] Run adapter + notification + auth suites → PASS. Commit `feat(integrations): DLT SMS, WhatsApp Cloud and SMTP adapters selected by environment`.

### Task 03: Per-athlete effort ("pass-around" mode) (FR-TRN-03, Must)

The API, sync schema and load maths already accept `marks[].rpe` (`packages/core/src/training/load.ts`); only the
forms drop it.

**Files:**
- Modify: `apps/web/src/features/training/SessionForm.tsx` (+ small `PassAroundPanel.tsx`), `apps/web/src/features/training/training.test.tsx`,
  `apps/mobile/src/screens/RecordSessionScreen.tsx` (+ pure helper in `apps/mobile/src/screens/session-marks.ts` with test), i18n `training.passAround.*`

**Interfaces:**
- Web: a "Per-athlete effort" switch; when on, each athlete marked present (or competition) gets an `RpeScale`
  defaulting to the squad effort; submitted marks carry `rpe` (number) instead of `null`; athletes whose value
  equals the squad value are sent `rpe: null` (no noise). Editing a saved session shows the stored per-athlete values.
- Mobile: same switch and a 0–10 chip row per present athlete; `marksWithRpe(marks, perAthlete, squadRpe)` pure helper.

- [x] Web test `sends each athlete's own effort in pass-around mode`: switch on, set athlete 2 to 8 → request body `marks` contains `{ athleteId: a2, rpe: 8 }`, others `rpe: null`.
- [x] Mobile helper test: values equal to the squad's become `null`; absent athletes never carry an `rpe`.
- [x] Implement; run training web + mobile suites → PASS. Commit `feat(training): per-athlete effort in pass-around mode on web and phone`.

### Task 04: Historical results import (FR-REG-09, PRD §16.6, Must)

**Files:**
- Create: `apps/api/src/modules/registry/import/plan-results.ts`, `apps/api/src/modules/registry/import/results-import.test.ts`
- Modify: `import/columns.ts` (`IMPORT_KINDS` += `'results'`, columns), `import/plan.ts` (`PLANNERS.results`),
  `import/service.ts` (capability `results.enter`, context loads athletes), `PlanDeps` (+ `assessment: AssessmentService`),
  `apps/api/src/modules/assessment/service.ts` (`recordResult(p, ctx, opts?: { legacy?: boolean })`),
  `apps/web/src/features/registry/ImportPage.tsx` (kind option), i18n `import.kinds.results`, `import.errors.*`

**Interfaces:**
- Columns: `athlete_id*` (State Athlete ID), `test_code*`, `measured_on*` (DD-MM-YYYY), `attempts*`
  (`;`-separated numbers, or one value), `method` (default `manual`), `status` (`valid|absent|injured|invalid`, default valid), `status_reason`.
- Planner: resolves the athlete within scope (`unknown_athlete`), the test version in force on `measured_on`
  (`unknown_test`), future date (`future_date`), parse errors (`invalid`), method not allowed (`method_not_allowed`),
  implausible value (`implausible`, using the same `resultFeedback` band), consent missing (`no_consent`), and a
  duplicate of an existing result for the same athlete/test/date/value (`duplicate_result`). `apply` calls
  `assessment.recordResult(payload, ctx, { legacy: true })`.
- `recordResult(..., { legacy: true })` stores `legacy = true`, skips the big-change confirmation (old data is
  reviewed in the dry run) but never the plausibility check, and still writes the recompute outbox entry and audit event.

- [x] Test `dry run lists row errors in English and Hindi`: rows with unknown athlete, unknown test, future date, implausible value → 4 errors with row and column.
- [x] Test `commit writes legacy results and queues a recompute`: 3 valid rows → 3 `results` rows with `legacy = true`, 3 outbox `analytics.recompute` entries, audit `result.create`.
- [x] Test `an athlete outside the officer's district is a row error`, and `the same file twice reports duplicate_result`.
- [x] Test 2,000 rows dry-run under 120 s (FR-REG-09 target) — `it(..., 180_000)`.
- [x] Implement; run registry + assessment suites → PASS. Commit `feat(registry): import historical test results with a dry run`.

### Task 05: Restore a full export into a clean instance (FR-INT-06, Must)

**Files:**
- Create: `apps/api/src/modules/admin/full-restore.ts`, `apps/api/src/modules/admin/full-restore.test.ts`, `apps/api/src/cli/restore.ts`
- Modify: `apps/api/package.json` (`restore` script), root `package.json` (`db:restore`), `docs/deployment.md`

**Interfaces:**
- `restoreFullExport(db: Db, zip: Uint8Array): Promise<{ tables: number; rows: number }>` — reads `manifest.json`
  (`format === 'khel-pragati-full-export'`, `version === 1`, else throws); refuses unless every exported table in the
  target is empty (`target_not_empty`); in one transaction with `set local session_replication_role = replica`
  (no FK/trigger order problems), inserts each CSV converting cells by manifest type (empty → NULL, `jsonb` parsed,
  arrays `text[]`/`uuid[]` from JSON text, `boolean`, numbers, timestamps); resets serial sequences
  (`setval(pg_get_serial_sequence(...), max)`) afterwards. Excluded secret columns stay NULL/default.
- CLI: `pnpm db:restore <export.zip>` migrates the target first, then restores, prints counts.

- [x] Test `round trip`: export the demo test DB → restore into a fresh migrated DB → row count per table equal; re-export CSVs byte-identical except `manifest.generatedAt`; `AuditService.verify()` on the restored DB → `ok: true`.
- [x] Test `refuses a non-empty target` and `refuses an unknown format`.
- [x] Implement; run admin suite → PASS. Commit `feat(admin): restore a full export into a clean instance`.

### Task 06: Web idle sign-out and home page clean-up (NFR-SEC-03, Must)

**Files:**
- Create: `apps/web/src/lib/idle.ts` (+ `idle.test.ts`)
- Modify: `apps/web/src/lib/session.tsx`, `packages/core/src/schemas/auth.ts` (`meResponseSchema.session: { idleMinutes }`),
  `apps/api/src/modules/auth` me handler, config `auth.web_idle_minutes` = 30, i18n `home.comingUpBody`, `session.idleSignedOut`

**Interfaces:**
- `startIdleTimer(minutes: number, onIdle: () => void, target?: Window): () => void` — resets on
  `pointerdown`, `keydown`, `wheel`, `touchstart`, `visibilitychange`; shares the last-activity time across tabs via
  `localStorage['kp.lastActivity']`; returns a stop function.
- Session signs out on idle and shows `session.idleSignedOut` on the sign-in page.
- Home: replace the P05 placeholder sentence with "Shortcuts to your pages" copy.

- [x] Test with fake timers: no activity for 30 min → `onIdle` once; a keydown at 29 min postpones it; activity in another tab (storage event) postpones it.
- [x] Implement; run web suite → PASS. Commit `feat(web): sign out after 30 idle minutes`.

### Task 07: Profile corrections approved by the institution head (FR-REG-10, Should)

**Files:**
- Create: `apps/api/src/modules/registry/corrections.ts`, `corrections.test.ts`, web `apps/web/src/features/registry/CorrectionsPage.tsx`,
  portal form section in `apps/web/src/features/portal/PortalForms.tsx`
- Modify: registry routes, `access.json` (`corrections.request`: athlete self, guardian self; `corrections.decide`:
  institution_head inst, district_officer dist, mis_admin state), config `registry.correctable_fields`
  (`["name_en","name_hi","date_of_birth","school","school_class","para_classification"]`), web routes (append), i18n

**Interfaces:**
- `class CorrectionService { request(user, athleteId, { field, newValue, reason }); list(user, { status }); decide(user, id, { approve: boolean, reason }) }`
  using the existing `profile_corrections` table. `request` stores `oldValue` and the athlete's `version` in the reason
  payload; `decide(approve)` applies the change through `AthleteService.update` (so version checks, minor/guardian rule
  and name normalisation apply), queues an analytics recompute when `date_of_birth` changes, notifies the requester
  (`correction_decided`), and audits `correction.requested` / `correction.approved` / `correction.rejected`.
- Routes: `POST /athletes/:id/corrections`, `GET /corrections?status=`, `POST /corrections/:id/decision`.

- [x] Tests: guardian requests a DOB correction → head of the athlete's institution sees it, head of another institution gets 404; approval changes `athletes.date_of_birth`, writes 3 audit events and an outbox recompute; field not in config → 400; record edited after the request → 409 `stale_correction`; coach cannot decide (403).
- [x] Implement API + web queue page + portal form; run suites → PASS. Commit `feat(registry): profile correction requests approved by the institution head`.

### Task 08: Guardian monthly summary by WhatsApp or SMS (FR-ATH-02, Should R2)

**Files:**
- Create: `apps/api/src/modules/portal/guardian-summary.ts`, `guardian-summary.test.ts`
- Modify: scheduler `extras.guardianSummary`, `server.ts`, config `portal.guardian_summary` (`{ dayOfMonth: 2, hourIst: 10, channels: ["whatsapp","sms"] }`),
  `messaging.whatsapp_templates` / `messaging.sms_dlt_templates` entries, i18n `notify.guardian_monthly.*`

**Interfaces:**
- `class GuardianSummaryJob { run(now?: Date): Promise<{ ran: boolean; sent: number; skipped: number }> }` — once per
  month on/after the configured day and hour (IST), idempotent per (guardian, month) via `message_log`/notifications
  check; for each athlete whose **current** consent includes `guardian_messages`, for each guardian: builds
  `{ name, month, attended, sessions, attendancePct, status }` from last month's attendance and the latest
  `progress_status`; guardians with a user account go through `NotificationService.notify` (channels from config,
  quiet hours and opt-outs apply); guardians without an account are sent directly through the adapters with a
  `message_log` row (WhatsApp opt-out still checked).

- [x] Tests: runs once per month; withdrawn `guardian_messages` consent → no message; guardian with an account gets an in-app + SMS row; guardian without an account gets a `message_log` entry; numbers in the text match the attendance rows.
- [x] Implement; run portal + notifications suites → PASS. Commit `feat(portal): monthly guardian summary by WhatsApp or SMS`.

### Task 09: "What works" — intervention outcomes (FR-ANL-12, Should R2)

**Files:**
- Create: `packages/core/src/alerts/what-works.ts` (+ test), `apps/api/src/modules/alerts/what-works.ts`, web `apps/web/src/features/alerts/WhatWorksPage.tsx`
- Modify: alerts routes, web routes (append), config `alerts.what_works` (`{ minCases: 5, lookbackDays: 730 }`), i18n

**Interfaces:**
- `summariseInterventions(rows: { typeCode: string; sport: string; ageBand: string; outcome: string | null; days: number | null }[], minCases: number): WhatWorksCell[]`
  where `WhatWorksCell = { typeCode, sport, ageBand, cases, improvedShare: number | null, medianDays: number | null, suppressed: boolean }`;
  improved = outcome in (`recovered`, `improved`); cells with `cases < minCases` are `suppressed` with shares nulled.
- `GET /alerts/what-works?sport=&ageBand=` (permission `cases.manage`, scope-filtered through the policy) → cells +
  `caution` text key; web page shows the table with sample sizes, a caution note ("descriptive; does not show cause")
  and a chart with "View as table".

- [x] Core tests: improved share and median exact on a fixture; `cases = 4` with `minCases 5` → suppressed, shares null.
- [x] API test: district officer sees only own-district cases; coach gets own squads only.
- [x] Implement; run suites → PASS. Commit `feat(alerts): descriptive what-works summary of intervention outcomes`.

### Task 10: Side-by-side video comparison (FR-VID-06, Should R2)

**Files:**
- Create: `apps/web/src/features/video/VideoCompare.tsx`, test cases in `video.test.tsx`
- Modify: `AthleteVideosTab.tsx` (select two videos → "Compare"), web route `/videos/compare?a=&b=` (append), i18n `video.compare.*`

**Interfaces:**
- `VideoCompare({ a, b }: { a: string; b: string })` — two panes (stacked on phones, side by side from tablet),
  each with its own `FrameScrubber`; a "Link stepping" switch steps both by the same number of frames, aligned at
  each pane's chosen sync frame (e.g. take-off); skeleton overlay per pane; both videos must be in the user's scope
  (each pane's `client.video.get` error shows in that pane only).

- [x] Component tests: linked stepping moves both frames by +1/−1 from their sync points; unlinked moves one; a 404 on one video shows an error in that pane while the other still works.
- [x] Implement; run video suite → PASS. Commit `feat(video): compare two attempts side by side with linked frame stepping`.

### Task 11: Regression, docs and progress

- [x] `pnpm test`, `pnpm typecheck`, `pnpm lint` all clean; record counts.
- [x] Update `IMPLEMENTATION_PROGRESS.md` (P21 task table, test log, issues), `FINAL_REPORT.md` §4–5, `.env.example`, `docs/deployment.md`.
- [x] Commit `docs(progress): complete phase 21`.

## Deferred (not in this phase, with the reason)

| Gap | Why deferred |
| --- | --- |
| Government SSO (FR-INT-03) | Needs the department's identity-provider details [C] |
| District boundaries on the map (FR-DSH-08) | Needs official boundary files [C] |
| Khel Sathi import (FR-REG-09) | Needs department access [C]; the CSV path (T04) covers the data |
| Growth-curve expected bands (FR-ANL-11) | Needs validated reference growth data and sport-scientist sign-off (§26) |
| On-device video measurement, clip encryption and 30-day device purge (FR-VID-02/03/04); encrypted phone DB (NFR-SEC-02) | Need native modules and a real Android device to verify (I-15) |
| Hindi as the default language (NFR-L10N-01) | Product decision: changes every demo screen and the first-load budget; the setting exists |
| Observability, load tests, PostgreSQL CI (NFR-OBS-01, NFR-PERF-02, I-04) | Infrastructure work outside the code base |
