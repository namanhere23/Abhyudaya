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

## Completion checklist
- [ ] T01 rules/triggers  - [ ] T02 routing  - [ ] T03 cases  - [ ] T04 escalation  - [ ] T05 notifications
- [ ] T06 ratings/simulation  - [ ] T07 web  - [ ] T08 mobile  - [ ] T09 tests green

## Known issues and next steps
* Production SMS needs DLT-registered templates and WhatsApp needs approved templates **[C]**.
