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
- [ ] T01 sessions  - [ ] T02 attendance  - [ ] T03 summaries  - [ ] T04 injuries  - [ ] T05 wellness
- [ ] T06 voice  - [ ] T07 web  - [ ] T08 mobile  - [ ] T09 tests green

## Known issues and next steps
* Speech recognition quality depends on the device engine; validation with real coaches is a pilot task.
