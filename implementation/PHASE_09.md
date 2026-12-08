# Phase 09 — Assessments and test day

**Priority:** P1 · **Depends on:** P07 · **Parallel with:** P08, P12
**Owned paths:** `apps/api/src/modules/assessment/**`, `apps/web/src/features/assessments/**`,
`apps/mobile/src/screens/tests/**`

## Objective and scope
Implement the versioned test library, batteries, test-day mode and result validation (PRD §10.2,
FR-ASM-01…09 except trials which land in P14) that feed the analytics engine.

## Features implemented
* Test library (reference data, editable): code, en/hi names, quality measured, unit, direction, protocol
  text, equipment, attempts and scoring rule (best/mean of N), plausibility ranges by age and sex, typical
  error, applicable ages and sports, allowed methods. Editing creates a new version; results keep theirs.
* Batteries: state general battery + sport-specific; resolution by age, sex and sport.
* Assessment events: institution, date, battery, surface, indoor/outdoor, temperature, administrator, timing
  method; hand-timing adjustment from config.
* Results: all attempts stored, scoring rule picks the counted value; method, device, entered-by; append-only
  with `supersedes_id` corrections; triggers analytics recompute.
* Validation: plausibility range block with reason; change > 3 typical errors from last result requires
  confirmation; absent/injured reasons.
* Exceptional results (> 99th percentile or past configured record threshold) held for evidence + district
  verification; excluded from talent signals until verified.
* Schedules: core battery every 8–12 weeks (config); due/overdue lists; overdue > 100 days raises alert.
* Printable bilingual score sheets with athlete QR codes; photo evidence attachment for paper mode.
* Web: test library admin, test-day station (protocol card, athlete queue, QR scan, numeric keypad,
  stopwatch with laps, validation strip, review grid, submit/lock).
* Mobile: same station offline with instant feedback (percentile, change, status) computed on device from
  cached norms via `@khel/core`.

## Detailed tasks
See IMPLEMENTATION_PLAN P09-T01…T10.

## Files and modules involved
API `modules/assessment/{tests,batteries,events,results,verification,schedules,sheets}.ts`;
`packages/core/src/assessment/{scoring,validation,method-adjust}.ts`; web/mobile test-day components.

## Expected outcomes
A full test day can be run on a phone offline and submitted, with instant feedback.

## Tests
* **Unit:** scoring rules; plausibility by age/sex; 3-TE confirmation; hand-timing adjustment; battery
  resolution ("U14 girl in hockey resolves to configured battery").
* **API:** test edit creates version; result correction is append-only; exceptional result held and
  excluded; verification by district officer only; overdue list.
* **Component:** numeric keypad entry, stopwatch laps, validation strip.

## Acceptance criteria
FR-ASM-01…08 acceptance criteria.

## What was delivered
* **Core rules** (`packages/core/src/assessment`), the same on the server and the phone:
  * Norm lookup with age interpolation (LMS), and percentiles that turn round for timed tests.
  * Battery resolution: priority first, then sport-specific, then sex-specific. The age range is inclusive.
  * Hand-timing adjustment from config.
  * Instant feedback: plausible range, change in typical errors, percentile, and the exceptional flag.
  * The due/overdue schedule.
  * `usableForSelection`, which keeps exceptional results out of selection until they are verified.
* **API** (`modules/assessment`):
  * **Test library.** An edit saves the test's next version, with a reason in the audit trail. An edit
    that changes nothing is refused. Results keep the version they were measured with, and each version
    shows how many results use it.
  * **Batteries** are listed with their tests.
  * **Test days.** One is planned for a squad (coaches) or a whole institution (supervisors), with a
    fixed battery or each athlete's own. Conditions change with optimistic concurrency. The workflow is
    planned → in progress → submitted → locked. Locking and reopening are for supervisors, and a
    submitted day takes no new results.
  * **Station view.** One read gives each athlete's battery, consent, the previous result per test, this
    day's results, and the settings and norms used for feedback.
  * **Results.** The server re-runs the same feedback as the device:
    * an implausible value or a change beyond the configured typical errors needs the tester's
      confirmation;
    * injured or invalid results need a reason;
    * corrections supersede and stay in the history;
    * each result queues an `analytics.recompute` outbox event.
  * **Exceptional results** are held. Evidence can be attached (base64 JSON, up to 4 MB, stored through
    the new file-storage adapter). Only the district and above verify, and verifying needs evidence.
  * **Due list** from `assessment.interval_days`. The overdue alert threshold comes from the
    `assessment_overdue` alert rule.
  * **Score sheets.** Printable bilingual sheets, one A4 page per test, with each athlete's signed ID-card
    QR and attempt boxes, plus a photo of the filled sheet on the test day.
  * **Access.** New grants `results.view`, `assessments.manage` and `tests.manage`. Event scope is the
    coach's own squads, or the institution in scope.
* **Sync:**
  * The reference pack carries batteries, norms and the assessment settings.
  * Results written on the phone go through the same assessment service.
* **Web** (`features/assessments`):
  * Test days list and planning dialog.
  * The station:
    * protocol card;
    * athlete queue with lookup by typed or scanned ID;
    * large number pad, and a stopwatch with laps for hand timing;
    * validation strip with the confirm step;
    * review grid;
    * start, submit, lock and reopen;
    * conditions editing, score-sheet printing and the sheet photo.
  * Verification queue, the due list, the test library with version editing, and a Tests tab on the
    athlete profile with corrections struck through.
* **Mobile:**
  * The Tests tab opens an offline test day: squad, planned test day if one was pulled, test, and an
    athlete queue.
  * Each athlete's battery is resolved on the phone by age, sex and enrolment sport.
  * Instant feedback comes from the core rules, with results written to the outbox. Unsynced results and
    corrections show at once.

## Differences from the plan
* **No norms yet.**
  * Norms are fitted in P10. Until an active norm version exists, percentiles show "no norms yet".
  * The exceptional flag still works through `assessment.exceptional_values`, which is config and empty
    by default.
* **Alerts are not raised yet.** Overdue and exceptional-verification alerts are raised by the alerts
  module (P13). This phase's due list and held queue use the same thresholds from the alert rules.
* **Talent exclusion.** `usableForSelection` is ready in `@khel/core` for the talent module (P14) to call.
* **Confirmation flag.** `confirmedOutlier` covers both an implausible value and a big change, so no
  schema change was needed.
* **Hand times** are stored as measured, marked as stopwatch. The adjustment is applied when comparing
  and scoring.
* **QR scanning at the station.**
  * Web: a USB/Bluetooth scanner or typing the ID; there is no in-browser camera scan.
  * Mobile: the existing card scanner opens an athlete. The test-day queue is picked by tapping.
* **Feature folders.** Feature code lives in `apps/web/src/features/assessments` and
  `apps/mobile/src/screens/TestDayScreen.tsx`, as in earlier phases, not `screens/tests/**`.

## Tests
* 351 passed / 0 failed in two consecutive full runs (`pnpm exec vitest run`). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase:
  * Core: norms and percentiles, battery resolution (including a U14 girl in hockey), the hand-timing
    adjustment, the 3-typical-error confirmation, exceptional values, schedules, and the selection rule.
  * API: 14 tests across the library, test days, the station, results and verification:
    * a test edit creates a version, and an unchanged edit is refused;
    * a coach can't plan a whole-institution day, and other coaches see 404;
    * results start the day and queue a recompute;
    * an implausible value or a big change needs confirming;
    * corrections are append-only;
    * an exceptional result is held, institution heads get 403, verifying needs evidence, and the
      district verifies;
    * a submitted day is closed, and locking is for supervisors only;
    * conditions use optimistic concurrency;
    * the due list carries the 100-day alert;
    * score sheets are bilingual with QR codes.
  * Policy spot checks for the new grants, and the reference pack's batteries and settings.
  * Web: number pad entry, stopwatch laps, the validation strip with confirmation, hand-timing adjustment,
    queue lookup by scanned ID, supervisor-only actions, and verification with and without evidence.
  * Mobile: offline battery resolution, the previous result, feedback parity, payload validation, and the
    test-day repositories.

## Completion checklist

- [x] The web station records the measurement date for a retest. The API enforces the configured event window and preserves same-date corrections in open events.
- [x] T01 library  - [x] T02 batteries  - [x] T03 events/results  - [x] T04 validation  - [x] T05 exceptional
- [x] T06 schedules  - [x] T07 sheets  - [x] T08 web  - [x] T09 mobile  - [x] T10 tests green

## Known issues and next steps
* Hand-timing correction constants await the local calibration study **[C]**; they are config values.
* Percentiles and the exceptional flag by percentile come alive when P10 fits and activates norms.
* Evidence and sheet photos go as base64 JSON, which limits them to 4 MB. Video evidence needs the video
  module's upload path (P11).
* The mobile test-day screen is typechecked and its logic unit-tested, but it has not been run on a
  device. Large on-screen keys on mobile use the phone's number keyboard.
* `FILE_STORAGE_DIR` must point to durable storage in production; the server refuses to start without it.
