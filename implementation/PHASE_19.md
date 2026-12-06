# Phase 19 — Athlete and guardian portal, privacy and administration

**Priority:** P1/P2 · **Depends on:** P07, P13, P16
**Owned paths:** `apps/api/src/modules/{portal,governance,admin}/**`, `apps/web/src/features/{portal,admin}/**`,
`apps/mobile/src/screens/portal/**`

## Objective and scope
The athlete and guardian portal (FR-ATH-01…03), consent and privacy management (FR-REG-08, FR-ADM-05,
DPDP rights), grievances (FR-ADM-07), and the administration console (FR-ADM-01, 02, 06, 08) including
audit-log viewing (FR-ADM-03) and full data export (FR-INT-06).

## Features implemented
* **Athlete portal:** own status, four metrics, percentiles, next targets/goals, upcoming tests and
  competitions, coach feedback and approved AI summary, gamification (badges, level, PRs, record distance);
  no other athlete's name anywhere; wellness check-in for CoE athletes.
* **Guardian portal:** linked children, monthly summary (also via WhatsApp/SMS with consent), consent view
  per purpose with withdrawal (effective ≤ 24 h, confirmation message), institution contact, grievance
  submission, profile-correction requests (FR-REG-10).
* **Consent registry:** all consents with versions; data-principal requests (access, correction, erasure,
  nomination) with statutory deadline countdowns (config) and closure tracking.
* **Grievances:** acknowledgement number within 1 minute, named handler, deadline, resolution, notifications.
* **Admin console:** users and positions (reassign position moves open cases and scope in one action;
  deactivate), master data editors (sports, events, tests, batteries, metric definitions + mappings,
  benchmarks, records, alert rules, badges, levels, leaderboards, focus-area rules, intervention types,
  reason codes), configuration (thresholds, deadlines, intervals, feature flags per institution, language
  defaults) with author + reason change log.
* **Audit viewer:** filter by actor/object/action/date; integrity verification result.
* **Full export:** all state data as zipped CSV + JSON schema manifest; demo reset button (demo mode only).
* Mobile: athlete and guardian portal screens.

## Detailed tasks
See IMPLEMENTATION_PLAN P19-T01…T09.

## Tests
* **Authorization:** athlete sees only self; guardian only linked children; portal responses contain no other
  athlete names (scan test); admin endpoints require admin capabilities.
* **API:** consent withdrawal propagates and blocks capture; DPR deadline computation; grievance ack number
  issued; position reassignment moves open cases; config change logged with reason; export manifest complete.
* **Component:** consent toggles with confirmation, master-data editor validation (weights sum to 1).

## Acceptance criteria
FR-ATH-01…03, FR-ADM-01…08, FR-REG-10, FR-INT-06 acceptance criteria.

## Completion checklist
- [ ] T01 athlete portal  - [ ] T02 guardian portal  - [ ] T03 consent/DPR  - [ ] T04 grievances
- [ ] T05 admin console  - [ ] T06 audit viewer  - [ ] T07 export/reset  - [ ] T08 mobile  - [ ] T09 tests green

## Known issues and next steps
* Statutory DPDP timelines are configurable placeholders until confirmed **[C]**.
