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

## Differences from the plan
* **One portal for athletes and guardians.** `GET /portal/athletes` returns the athletes the caller may open
  (an athlete: self; a guardian: every linked child), and `GET /portal/athletes/:id` composes the view from
  the existing insights, goals, gamification and narrative services rather than new tables. Record holders'
  names are removed unless the record is the athlete's own.
* **Who can withdraw consent.** Guardians hold `consent.manage` for their own children; athletes (minors)
  see what is in force but cannot withdraw. Withdrawal is one purpose at a time, after a confirmation that
  states `privacy.withdrawal_effect_hours`; the guardian and the institution heads are notified. Giving
  consent again stays at the institution (it needs the guardian's verified code).
* **Grievances** get an acknowledgement number `<ackPrefix>-YYYYMMDD-NNNN` at once, a handler from the
  `grievances.settings.routing` ladder and a deadline of `privacy.grievance_deadline_days`. Categories are
  reason codes (`grievance_category`), editable in master data.
* **Data-principal requests** carry their own deadline per kind (`privacy.dpr_deadline_days`) and close as
  *completed* or *refused* with a response sent to the requester.
* **Master data** is one generic editor for twelve reference tables, driven by the field list the server
  derives from the schema: permanent codes are set once, JSON documents (badge criteria, focus-area
  conditions) are validated, and effective-dated rows (benchmarks, weights) are superseded rather than
  edited. Metric weights have their own editor, which checks the sum with the same `checkWeights` the
  server uses. Alert rules, test definitions and settings keep the pages built in earlier phases.
* **Feature flags** are per-institution overrides of a state default, logged in `config_changes` with the
  reason; video capture honours `video_measurement`.
* **Full export** is a download (`GET /admin/export/full`) for state-level administrators: one CSV per
  table plus `manifest.json` (columns, types, row counts). Tables and columns holding secrets are listed in
  `exports.full` and left out. The download is audited as a sensitive action.
* **Position hand-over** now also moves the post's open cases to the new holder (closed cases keep their
  history).
* **Not built this phase:** the monthly summary sent by WhatsApp/SMS (the portal shows the approved
  summary; sending waits for the messaging templates), and a picker for the new holder on hand-over (the
  user id is typed).

## Tests
* **API: 17 new tests.**
  * Portal (3): the view for an athlete and a guardian; no other athlete's name anywhere (scan test,
    mutation-checked); consent withdrawal blocks recording and notifies.
  * Governance (4): grievance acknowledgement, handler and deadline; resolution notifies; DPR deadlines by
    kind and closing; consent registry scoped and audited.
  * Master data (6): catalogue and fields; permanent codes; invalid documents refused; effective-dated
    supersession; weights must add up to 1; non-admins refused.
  * Feature flags (1): an institution switched off stops video capture, the reason is logged, and the
    default comes back.
  * Admin (3): audit search by action prefix and IST dates with actor names, literal wildcards, chain
    verification; full export zip and manifest without secrets; demo reset only in demo mode.
  * Position hand-over now also checks that open cases move and closed ones stay (existing platform test).
* **Core: 2 tests.** `checkWeights` and `validateCondition`.
* **api-client: 1 test.** Portal, governance and admin URLs and bodies.
* **Web: 5 tests.** Consent switch asks first and sends only on confirm; an athlete sees no switches and
  files a correction request; the weights editor blocks a set that does not add up to 1 and saves one that
  does; a row edit leaves out the permanent code and refuses bad JSON; form text to typed values.
* **Mobile: 2 tests.** The portal view is cached and served offline; other errors reach the caller.
* **Full suite:** 739 passed, 0 failed (712 before this phase). `pnpm typecheck` and `pnpm lint` are clean.

## Completion checklist

- [x] Family inbox links open the child's grievance or data request. New accounts use the configured language, and institution WhatsApp overrides apply at queuing and delivery.
- [x] T01 athlete portal  - [x] T02 guardian portal  - [x] T03 consent/DPR  - [x] T04 grievances
- [x] T05 admin console  - [x] T06 audit viewer  - [x] T07 export/reset  - [x] T08 mobile  - [x] T09 tests green

## Known issues and next steps
* Statutory DPDP timelines are configurable placeholders until confirmed **[C]**.
* **Erasure and access are tracked, not carried out.** Closing an erasure request records the outcome; the
  data is not deleted automatically, and no ready-made data package is produced for an access request.
* **Upcoming competitions** are matched on sport and district only, not on the athlete's age category.
* **Institution contact** is the institution head's phone from their account; there is no separate public
  contact number yet.
* **Full export size.** The zip is built in memory; at state scale it should be streamed or produced as a
  background job.
