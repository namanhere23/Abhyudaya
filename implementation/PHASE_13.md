# Phase 13 — Alerts, cases, interventions and notifications

**Priority:** P1 · **Depends on:** P10 · **Parallel with:** P14, P15, P16
**Owned paths:** `apps/api/src/modules/{alerts,notifications}/**`, `apps/api/src/jobs/{escalation,digest}.ts`,
`apps/api/src/adapters/{sms,whatsapp,push}/**`, `apps/web/src/features/alerts/**`, `apps/mobile/src/screens/alerts/**`

## Objective and scope
Close the loop from analytics to action (PRD §10.5, FR-ALR-01…08) and deliver early-warning alerts through
in-app, push, SMS and WhatsApp channels where configured.

## Features implemented
* Alert rules table (type, enabled, thresholds, severity, owner role, deadline days, version) for: stalled,
  declining, absence streak/attendance drop, assessment overdue, exceptional result awaiting verification,
  data-quality issue, emerging talent, BMI-for-age concern, injury past expected return.
* Each alert stores severity, rule version, evidence snapshot and a plain-language "why am I seeing this".
* Routing by type and scope; default deadlines from config; one open case per athlete per type; repeats
  suppressed; snooze with reason ≤ 30 days.
* Case state machine: New → Acknowledged → Action planned → Follow-up due → Resolved (outcome code) |
  Dismissed (reason code); "recovered" requires a follow-up result.
* Interventions: type (reference list), owner, due date, notes, scheduled follow-up assessment.
* Escalation job (every 15 min): missed deadline climbs one level (coach → institution head → district →
  division/Directorate) and notifies both.
* Notifications service: in-app inbox, push (Expo push adapter), SMS (DLT template adapter), WhatsApp
  (approved-template adapter, opt-in/opt-out), daily digest, per-user preferences, quiet hours 21:00–07:00
  enforced server-side for SMS/WhatsApp; bilingual templates from i18n; delivery log. Providers are
  configured by env; the console adapter is used in development.
* Usefulness rating per alert + reason; precision per type on admin dashboard; threshold-change simulation
  over last quarter.

## Detailed tasks
See IMPLEMENTATION_PLAN P13-T01…T09.

## Tests
* **Unit:** each alert trigger (positive and negative fixtures); state machine transitions (illegal ones
  rejected); quiet-hours scheduler at boundaries in IST; escalation ladder.
* **API:** duplicate open case suppressed; routing to correct owner per scope; resolve "recovered" without
  follow-up rejected; snooze > 30 days rejected; WhatsApp opt-out honoured; simulation counts.
* **Component:** inbox sorting by deadline, case panel actions.

## Acceptance criteria
FR-ALR-01…08 acceptance criteria; nightly integrity check finds no duplicate open cases.

## Differences from the plan
* One open case per subject and type is enforced by a partial unique index (`cases_one_open_idx`,
  migration 0003), not only by the engine. A duplicate cannot be written, so the nightly integrity check
  is the database constraint itself. Repeats are kept as suppressed alerts linked to the open case and
  shown as "fired again N times".
* Subjects are athletes for most rules, a result for `exceptional_verification`, an injury for
  `injury_overdue` and an institution for `data_quality`. Institution rules route to the district officer.
* The daily digest is `NotificationService.digest()`, run by the scheduler, not a separate `jobs/digest.ts`.
  Escalation and follow-up-due moves are in `jobs/escalation.ts`. The scheduler also consumes
  `analytics.status_changed` and `analytics.data_corrected`, runs every rule once a day after the day's full
  analytics run, and delivers due messages. Its intervals come from config
  (`alerts.escalation_check_minutes`, `alerts.digest_hour_ist`).
* Notification preferences reuse the existing `notification_preferences` table (one row per channel).
  Switching WhatsApp off records a `messaging_opt_outs` row. The opt-out is checked again at send time, so
  a message queued before the opt-out is not sent.
* The BMI-for-age rule reads the norm named in `alerts.bmi_reference`. Without that reference loaded it
  raises nothing.
* The phone screen is `apps/mobile/src/screens/AlertsScreen.tsx` with pure logic in `lib/cases.ts`,
  following the flat screen layout, instead of `screens/alerts/`. Cases are worked online, because the
  workflow checks versions and scope on the server. The last loaded inbox is cached and shown read-only
  offline. "Recovered" needs a follow-up result and is chosen on the web.
* The inbox order (overdue first, then soonest deadline) lives in `@khel/core` (`sortCaseInbox`) and is
  shared by web and mobile.

## Tests
* 509 passed / 0 failed (`pnpm test`, 68 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase (40 tests):
  * Core: 15 tests. Each trigger with positive and negative fixtures, legal and illegal case transitions,
    quiet hours at the IST boundaries, the escalation ladder and the inbox order.
  * Adapter: 2 tests. Expo push sends the batch and marks unregistered tokens.
  * API: 12 tests. Covered:
    * coach routing, the bilingual reason and the first-owner notification;
    * a repeat suppressed, and the unique index refusing a second open case;
    * district routing for an institution rule, and injury cases opened once;
    * visibility in scope, illegal steps, the 412 on a stale version;
    * "recovered" refused without a follow-up result, and unknown codes refused;
    * an intervention moving the case to "Action planned", and the follow-up date to "Follow-up due";
    * usefulness and precision, and a snooze over 30 days refused;
    * escalation held while snoozed, one level up with both owners told, and the top-of-ladder reminder;
    * SMS and WhatsApp held in quiet hours and sent at 07:00 IST, with a masked delivery log;
    * the WhatsApp opt-out honoured at send time, and one digest a day;
    * a status change opening a stalled case and a correction closing it as `data_corrected`;
    * simulation counts and rule versioning.
  * api-client: 1 test (URLs and methods).
  * Web: 6 tests. Inbox sorting, the case panel with why and evidence, acknowledge with the version,
    resolve needing an outcome (with "Recovered" disabled without a follow-up), the conflict message on
    snooze, and the bell's unread count with channel preferences.
  * Mobile: 4 tests. Inbox order and the offline cache, server refusals not hidden, transitions and the
    actions of each step, and snooze choices within the limit.

## Completion checklist
- [x] T01 rules/triggers  - [x] T02 routing  - [x] T03 cases  - [x] T04 escalation  - [x] T05 notifications
- [x] T06 ratings/simulation  - [x] T07 web  - [x] T08 mobile  - [x] T09 tests green

## Known issues and next steps
* Production SMS needs DLT-registered templates and WhatsApp needs approved templates **[C]**.
* The phone does not register its Expo push token yet: `expo-notifications` is not installed. The endpoint
  (`PUT /devices/:id/push-token`), the client call and the Expo adapter (`PUSH_PROVIDER=expo`) are ready.
  Until then, push reaches only devices whose token is set.
* BMI-for-age alerts need the WHO BMI-for-age reference loaded as the norm named in `alerts.bmi_reference`.
* Emerging-talent alerts read `talent_signals`, which Phase 14 fills.
* Competition ratings are still recomputed on demand (`POST /ratings/recompute`). They are not yet on the
  nightly schedule.
