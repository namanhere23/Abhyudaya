# Phase 08 — Training log and voice-based entry

**Priority:** P1 · **Depends on:** P07 · **Parallel with:** P09, P12
**Owned paths:** `apps/api/src/modules/training/**`, `apps/web/src/features/training/**`,
`apps/mobile/src/screens/{today,attendance,session}/**`

## Objective and scope
Give coaches a one-minute daily loop (PRD §10.1, FR-TRN-01…08): Today screen, default-present attendance,
session logs with effort-based load, injury and wellness records, and Hindi/Hinglish voice entry that drafts
a session log for confirmation.

## Features implemented
* Today: squads' scheduled sessions from timetables, tasks (tests due, open cases, verifications).
* Sessions: template from sport library (reference data), type tags, planned/actual minutes, squad RPE 0–10
  with Hindi anchor words, optional per-athlete RPE; **load = RPE × minutes**; weekly load chart.
* Attendance: default present (configurable per institution), statuses present/absent/leave/sick/injured/
  competition/unexplained, bulk actions; LWW conflict rule with both versions audited.
* Late entries: ≤ 7 days allowed (config `training.late_entry_days`), older needs institution-head
  approval; every edit stores before/after.
* Summaries: per athlete (4 weeks, season), squad, institution; absence streak detection feeds alerts.
* Injuries: date, body area, type, training impact, expected return; medical notes visible to medical roles
  only; injured periods excluded from stall detection.
* Wellness: sleep, fatigue, soreness, stress, mood (1–5); red-flag prompt says "check in".
* **Voice entry:** browser Web Speech API / mobile speech-to-text → transcript → parser (LLM adapter when
  configured, otherwise rule-based Hindi/Hinglish/English parser for counts, minutes, effort, session type,
  absences by name, injuries) → editable draft; nothing saved without confirmation.

## Detailed tasks
See IMPLEMENTATION_PLAN P08-T01…T09.

## Files and modules involved
API `modules/training/{sessions,attendance,summaries,injuries,wellness,voice}.ts`;
`packages/core/src/training/{load,streaks,voice-parser}.ts`; web and mobile screens.

## Expected outcomes
A coach can log a 30-athlete session with three absences in under 20 seconds of interaction.

## Tests
* **Unit:** load calculation; streak detection across sessions; late-entry rule boundary (day 7 vs day 8);
  voice parser on a fixture set of Hindi, Hinglish and English utterances (≥ 85% field accuracy).
* **API:** attendance bulk save, LWW resolution, 8-day-old entry blocked without approval, approval flow;
  medical notes hidden from coach role; summaries.
* **Component:** roster grid toggles and reason sheet; RPE scale shows Hindi anchors.
* **Offline:** attendance recorded offline syncs correctly (mobile engine test).

## Acceptance criteria
FR-TRN-01…08 acceptance criteria.

## Completion checklist
- [x] Web session chat accepts spoken or typed follow-up answers. An explicit group statement fills eligible roster rows. A headcount alone prompts for confirmation or names. The coach can resolve conflicting attendance, confirm missing fields or explicitly leave optional details blank before saving.
- [x] T01 sessions  - [x] T02 attendance  - [x] T03 summaries  - [x] T04 injuries  - [x] T05 wellness
- [x] T06 voice  - [x] T07 web  - [x] T08 mobile  - [x] T09 tests green
- [x] Web session dictation supports a spoken language independent of the screen language, live transcript correction after dictation, and review of named attendance exceptions before saving.
- [x] Coaches can set up an on-device transcription worker and record a 30-second clip when the browser speech service is unavailable. Model setup and microphone capture each require a separate click.

## What was delivered
* **API** (`modules/training`):
  * `PUT /training/sessions/:id` saves a session and its changed marks in one request. The client makes
    the id, so a retry or an offline replay is safe. Load is RPE × minutes, worked out in `packages/core`.
    Attendance is last-writer-wins, and every change keeps its before and after values in the audit history.
  * Late entries: anything older than `training.late_entry_days` is saved as *pending* and does not count
    until an institution head or district officer approves it. Their own late entries are approved at once.
  * Today view: timetable slots for the weekday, sessions already logged, and tasks (late entries to approve,
    open injuries, wellness check-ins to follow up).
  * Change history per session, and session templates from the sport reference data.
  * Summaries for an athlete (4 weeks, season, weekly load for 12 weeks, injured periods), a squad and an
    institution. An absence flag uses the thresholds of the `absence` alert rule, so the summary and the
    future alert agree.
  * Injuries: medical notes can be written and read with `medical.view` only, and are masked for everyone
    else.
  * Wellness check-ins: one per athlete per day, behind the `wellness` consent gate. Red flags use config
    thresholds and can be followed up.
  * Voice entry exposes `POST /training/voice/transcribe`, `POST /training/voice/parse` and `GET /training/voice/vocabulary`. Web recordings and reviewed transcripts can use the server's configured Meta models. The shared parser provides the offline and provider-failure fallback.
* **Core:**
  * Load, late-entry rule, absence streaks and wellness red flags.
  * The rule-based Hindi/Hinglish/English parser: minutes, effort, session types, everyone present, counts,
    absences by name with reasons, injuries by body area, and ambiguous names.
  * `session-draft`, shared by web and mobile: applying a draft to the form never marks an athlete without
    consent. It also finds changed marks and counts the roster.
* **Web** (`features/training`):
  * Today, the session list with an approval filter, and the session page with attendance toggles, mark everyone
    present, a reason sheet, the 0–10 effort scale with Hindi or English anchor words, type tags and templates.
    The voice panel accepts Meta transcription, on-device dictation, browser speech or typed text. It drafts
    the reviewed transcript on the server or uses the loaded vocabulary on the device when offline.
  * Approve or reject a late entry with a note; change history.
  * Squad attendance and load page, and a Training tab on the athlete profile with a weekly load chart.
  * Injuries and wellness pages.
  * Saves made offline go into the PWA queue.
* **Mobile:**
  * Today shows each squad's timetabled slots, read from the synced timetable, and opens a new session for a
    slot.
  * Recording a session adds type tags and the reason sheet from the reference pack's absence reasons.
  * A typed or dictated log fills the form with the same core parser, fully offline.
  * Reasons and type tags are queued and synced like any other change.
* **Sync:**
  * Squads carry their timetable. A bucket shape version makes each phone pull its scope once more.
  * The reference pack carries the device's reason codes. Phones holding an older pack fall back to plain
    statuses until the next pack arrives.

## Differences from the plan
* **Late entries are kept, not refused.** An entry older than 7 days is saved as pending and excluded from
  summaries until approved, so the coach's work is not lost.
* **Web voice and templates.** Coaches can record with Meta, review the transcript, then apply an LLM draft. Names are matched against the squad locally. Selecting a session template applies its defaults and keeps the selected template visible.
* **Narrower Today tasks.** Today shows training tasks only. Tests due come with P09 and open cases with P13.
* **The absence flag is shown but raises no alert.** Raising and routing the alert is P13.
* **No per-athlete effort entry in the forms.** The API and sync accept it, but neither form captures it
  yet; the squad effort applies.
* **Mobile dictation goes through the phone keyboard's microphone into the log box.** The app has no
  in-app speech button, which needs a native module and a device build.
* **Feature folders.** Feature code lives in `apps/web/src/features/training` and
  `apps/mobile/src/screens`, as in P07.
* **Fix made along the way.** `ConfigService.get` reloaded its cache on the connection pool while a
  transaction was open, which deadlocked PGlite once the 30 s cache expired during a long import. Config
  reads now take the transaction's executor.

## Tests
* 308 passed / 0 failed in three consecutive full runs (`pnpm exec vitest run`). `pnpm typecheck` and
  `pnpm lint` are clean.
* New this phase:
  * Training API, sessions: 10 tests covering bulk save, last-writer-wins, the 8-day-old entry waiting for
    approval, the approval flow and summaries.
  * Training API, health: 12 tests covering injuries (medical notes hidden from coaches) and wellness.
  * Core training rules (load, streaks, late-entry boundary at day 7 vs day 8).
  * The voice parser fixture set: the held-out utterances score 94 of 96 fields (98%, target ≥ 85%).
  * Session draft helpers, the sync reference pack's reason codes and timetables, and the config service's
    executor.
  * Web: attendance toggles and reason sheet, mark everyone present, Hindi effort anchors, voice fill,
    Today slots and late-entry approval.
  * Mobile: offline vocabulary and parsing, timetable slots, and a session logged offline with a leave
    reason syncing as recorded.

## Completion checklist
- [x] T01 sessions  - [x] T02 attendance  - [x] T03 summaries  - [x] T04 injuries  - [x] T05 wellness
- [x] T06 voice  - [x] T07 web  - [x] T08 mobile  - [x] T09 tests green

## Known issues and next steps
* Speech recognition quality depends on the device engine; validation with real coaches is a pilot task.
* SQL `current_date` is UTC under PGlite and in a UTC database, while the app's day is IST. Squad assignment
  validity and the wellness 7-day window can be off by one day between 00:00 and 05:30 IST. This should be
  fixed by passing the IST date from the app (P20 hardening, or earlier if a phase touches those queries).
* An athlete's own wellness note is masked from them in the staff views. The athlete portal (P19) should
  show athletes their own notes.
* The "under 20 seconds for 30 athletes with three absences" outcome follows from the design (everyone
  starts present, then three taps on the reason sheet) but has not been timed with coaches.
* The mobile screens are typechecked and their logic is unit-tested, but they have not been run on a device.
* Under the full parallel suite, whole-app web tests wait up to 10 s per element and 15 s per test. The
  training tests compile their lazy pages before the timed tests start.
