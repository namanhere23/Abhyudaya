# Khel Pragati — final implementation report

**Date:** 08-12-2026 · **Scope:** PRD MVP + Release 2 (docs/PRD.md), 21 phases, 192 tasks · **Status:** all
phases complete (phase 21 closed the PRD gaps listed in implementation/PHASE_21.md)

Khel Pragati is built as one TypeScript monorepo. A Fastify API serves both the React web console
(responsive, installable, works offline) and the Expo mobile app (offline-first, syncing with the same
API). All scoring maths lives in one shared package, so the device and the server give the same numbers.
Every rule, threshold, weight, benchmark, badge and leaderboard is data, seeded with defaults and editable
by administrators with effective dates and an audit trail. Synthetic demo data is kept apart and can be
reset.

## 1. What was built

| Area (PRD module) | Delivered |
| --- | --- |
| Identity and access | Phone OTP (coaches, athletes, guardians); official password and OTP sign-in; rotating refresh tokens with theft detection; positions and scope switching; role → capability → scope rules enforced on every route; relationship rules (coach to own squads, guardian to own child); consent-purpose checks; field-level masking; break-glass access; hash-chained audit log |
| Registry (REG) | Permanent State Athlete and Coach IDs with check digits; institutions, facilities, squads and enrolments with effective dates; duplicate detection with Hindi/English phonetic matching; CSV import with a dry run; QR ID cards; guardian OTP consent |
| Training (TRN) | Session log with one-tap attendance, effort (RPE) and load; offline queue on web and phone; Hindi/English voice entry; wellness check-ins; injuries; late-entry rules |
| Assessment (ASM) | Versioned test library and batteries; test days from plan to submission with a station view; instant plausibility and percentile feedback; re-check of large changes; verification of exceptional results; bilingual score sheets; due lists; offline test day on the phone |
| Analytics (ANL) | LMS norms; four performance metrics with explanations; conditional progress, reliable change and composite progress; progress status with reasons; maturity and relative age; nightly and on-demand runs; the same engine on the device |
| Athlete profile | Dashboard, metric history, goals and roadmap to the next benchmark, competition history, AI summary |
| Competitions (CMP) | Calendar and results; verification; bouts and Glicko-2 ratings; cross-competition normalisation; AI score-sheet extraction with human review |
| Alerts and cases (ALR) | Configurable rule engine; one open case per subject and type; routing, escalation and quiet hours; interventions and outcomes; in-app, SMS, WhatsApp and push adapters with digests and opt-outs |
| Talent (TAL) | Talent signals with uncertainty ranges and cohort flags; watchlist; nominations; selection events with masked candidates and a make-up check; trials |
| Coaching (COA) | Coach summaries per review period; funnel plot (never a ranking); Coach Development Index (mixed model, Release 2); development plans; coach requests; anonymous athlete survey; notes window before officers see a review |
| Gamification (GAM) | Badges with reasons; levels and XP; streaks; personal and state records; leaderboards with fair categories and masked names |
| Dashboards and reports (DSH) | Role dashboards from squad to state with drill-down; KPIs with definitions; map; facility monitoring; data-quality workbench and Institution DQ Score; scheduled bilingual PDF reports; watermarked exports with Directorate approval above a threshold |
| Narratives and video (NAR, VID) | Grounded, pseudonymised AI narratives with a template fallback and approval; in-browser pose measurement for jumps, reps and sprints; consent-gated upload, server check, confirmation into results and retention purge |
| Portal (ATH) | Athlete and family portal on web and phone, in plain English or Hindi; consent registry and withdrawal; grievances; data-protection requests |
| Administration (ADM) | Master data and metric-weight editors with effective dates; thresholds and rules; feature flags; user management; audit search; full data export; demo reset |
| PRD gap closure (P21) | Daily audit-chain check with an alert to administrators; production SMS (DLT HTTP gateway), WhatsApp Cloud API and SMTP adapters chosen by environment; per-athlete effort in pass-around mode on web and phone; historical test-result import with a dry run; restore of a full export into a clean instance (`pnpm db:restore`); web idle sign-out; profile corrections approved by the institution head; monthly guardian summary by WhatsApp or SMS; "what works" summary of intervention outcomes; side-by-side video comparison with linked frame stepping |
| Hardening (P20) | End-to-end stories, responsive, accessibility and performance suites; security sweep over every route; security headers; secrets scan; bundle budget; guided demo tour; README, deployment guide and methodology note |

## 2. Test results

| Suite | Result |
| --- | --- |
| Unit, database, API and component tests (`pnpm test`, Vitest) | 814 passed / 0 failed in 123 files (core, db, api, api-client, i18n, web, mobile, scripts); 757 at the end of P20, +57 in P21 |
| End-to-end (`pnpm test:e2e`, Playwright, fresh demo database) | 20 passed / 0 failed in 6.9 min: a smoke test and 8 stories, 4 responsive, 6 accessibility, 1 performance |
| Typecheck (`pnpm typecheck`) and lint (`pnpm lint`) | clean |
| Web first load (`pnpm perf:bundle`) | 221 KB gzipped JS against a 250 KB budget (was 299 KB before P20) |
| API reads, p95 over 30 calls on the demo database | athlete profile 160 ms, district dashboard 219–291 ms, search 7–9 ms, state dashboard 5 ms when cached (two minutes); the state dashboard uncached takes 1.4 s, within the 4 s budget for state-scope pages (NFR-PERF-01). Budget: p95 ≤ 400 ms (NFR-PERF-02) |
| Accessibility (axe, WCAG 2.1 A/AA) | no serious or critical findings on the sign-in page and 15 key pages across four roles; keyboard: skip link, visible focus, focus trapped in dialogs and returned on close |
| Responsive | 15 key pages at 375, 768, 1280 and 1440 px: no horizontal overflow; bottom navigation on phones, side rail from tablets up |
| Security sweep | every one of the API's routes declares a permission. Anonymous callers get 401 on every non-public route. The athlete role gets 403 on every route it lacks. An out-of-district officer never sees another district's athlete. Hostile path parameters and bodies give no 5xx and no prototype pollution. Security headers are sent, on errors too |
| Secrets scan (`pnpm security:secrets`) | 0 findings in the tracked files |
| Dependency audit (`pnpm security:audit`) | 4 moderate, all transitive (see §4) |

The E2E stories, in order: a coach logs a session with three absences and a second one offline that
syncs on reconnect; a test day from plan to submission with instant feedback; an athlete's four metrics,
explanation and a new goal; an alert case from acknowledgement to resolution; the district officer's
drill-down, data-quality decision, talent watchlist and coach review; badges, leaderboards and records; the
guardian portal in Hindi with a consent withdrawal; and an administrator's weight change that moves an
athlete's metric score without a code change.

Problems the P20 suites found, all fixed with tests:

* An offline save on the web waited forever instead of queueing.
* A district dashboard failed (500) when a planned test day had no name.
* The talent watchlist stayed empty on a new deployment until the configured weekday.
* A replaced metric weight overlapped its successor for a day, so the old and new weights were both in
  force.
* Families saw a reason code instead of words.
* The state dashboard took about 1 s per call; it is now cached for a configured two minutes.
* Dialogs did not return focus to the button that opened them.
* There were two contrast and label problems in the top bar.
* The level card overflowed on tablets.

## 3. How to run

See [README.md](README.md) (set-up, scripts, demo), [docs/deployment.md](docs/deployment.md) (PostgreSQL,
environment, build, upgrades), [docs/methodology.md](docs/methodology.md) (how every score is computed) and
the live API reference at `/docs`.

## 4. Known limitations

* **Not run against a real PostgreSQL server.** Every test uses PGlite (the same Postgres engine, embedded).
  The `pg` driver path for `DATABASE_URL` has not run against a PostgreSQL 16 server. Do that first, in CI
  with a Postgres service (I-04).
* **The mobile app has not run on a phone.** Its logic, offline store and sync are unit-tested, and it was
  checked in the Expo web build; the camera QR scan needs a real device (I-15).
* **Tokens on the web are in localStorage.** The refresh token should move to an httpOnly, SameSite cookie
  (I-12).
* **One API instance runs the jobs.** The scheduler, rate limits and the dashboard cache are in-process.
  Scaling out needs a switch to run the scheduler on one instance and a shared store such as Redis for
  rate limits (I-08).
* **Performance is gated for a single client.** The p95 checks run one request at a time on the demo
  database (1,188 athletes). A load test at the PRD's concurrency, for example with k6 against
  PostgreSQL, is still to be done.
* **Dependency audit.** Four moderate advisories, all transitive and in build or import paths rather than
  request handling: `uuid` and `glob` via exceljs and archiver, and `minimatch` via expo tooling. Accepted
  until the upstream packages update; re-check with `pnpm security:audit` each release.
* **Effective-dated weights.** A new metric weight applies to tests taken from the day it takes effect. A
  metric score from older tests keeps the weights of its own cycle, so a weight change does not rewrite
  history. This is intended, but it can surprise someone expecting every score to change at once.
* **Talent masking.** Candidate names are masked in selection pools. The watchlist itself shows names to
  officers with talent access.
* The weights editor's metric selector shows metric codes (e.g. `speed`) next to the sport rather than
  translated names.
* The audit chain cannot detect deletion of its newest events without checkpoints stored outside the
  database (I-07).
* An access token stays valid for up to 15 minutes after a position is removed; refresh tokens are revoked
  at once (I-09, accepted).
* Government single sign-on (OIDC) needs the department's identity-provider details (I-10).
* **Field-level encryption is not implemented.** `FIELD_ENCRYPTION_KEY` is reserved but nothing reads it;
  sensitive fields are protected by access rules, masking and the audit log (I-21).
* **Messaging templates are not registered.** The SMS and WhatsApp adapters send only templates listed in
  `messaging.sms_dlt_templates` and `messaging.whatsapp_templates`, and both lists ship empty, so the
  Directorate must add the DLT and Meta template IDs (including `guardian_monthly`) before switching the
  providers on (I-22).
* **Restore needs a database superuser.** `pnpm db:restore` suspends foreign keys while loading
  (`session_replication_role`), which PostgreSQL allows only to a superuser; it has run on PGlite only (I-04).
* **Guardian summary on a crash.** A month is claimed before the first message goes, so a run that stops
  part way leaves the remaining families without that month's summary rather than messaging anyone twice
  (I-23).
* Profile correction requests carry the field and the new value but no free-text note from the family.
* Side-by-side video comparison is in the web console only, not in the mobile app.

## 5. Remaining work

1. Run the API, migrations and the full suite against PostgreSQL 16 in CI, and add a load test.
2. Try the Android app on low-end phones in a pilot district, including camera scan and offline test days.
3. Move the web refresh token to an httpOnly cookie; add a scheduler switch and a shared rate-limit store
   before running more than one API instance.
4. The technical committee confirms the default norms, metric weights, status cut-offs, alert rules and
   badge criteria (PRD items marked [C]). They are data, so no code changes are needed.
5. Register the SMS DLT and WhatsApp templates, set the provider credentials (the adapters exist), connect
   push, and connect the department's SSO.
6. External audit-log checkpoints, and a third-party security and accessibility review before launch.
7. Items deferred from phase 21, each waiting on something outside the code: district boundary files for
   the map, Khel Sathi access, validated growth-reference data, on-device video measurement and encrypted
   phone storage (need a real Android device), field-level encryption, and the product decision on Hindi as
   the default language.
