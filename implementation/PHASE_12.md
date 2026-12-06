# Phase 12 — Competitions and AI result extraction

**Priority:** P1 (MVP) / P2 (extraction, ratings) · **Depends on:** P07 · **Parallel with:** P08, P09
**Owned paths:** `apps/api/src/modules/competition/**`, `apps/web/src/features/competitions/**`,
`apps/mobile/src/screens/competitions/**`, `packages/core/src/competition/**`

## Objective and scope
Manage competitions and results (PRD §10.4, FR-CMP-01…06): calendar, manual entry with evidence,
verification, head-to-head bouts, cross-event normalisation, Glicko-2 ratings and AI extraction of
result sheets with human confirmation of every row.

## Features implemented
* Calendar: name, organiser, level (district → international), stream, sport, age categories, dates,
  venue; coach proposals approved by district officer.
* Results: event, round, performance + unit, rank, medal, field size, wind, evidence file; unverified until
  verified (district; Directorate for state+); single and bulk verification; analytics weight by state.
* Bouts: opponent (linked or free text), score, outcome; bout history on profile; Glicko-2 ratings
  recomputed per rating period.
* Normalisation: percentile within age category and sex per event; scoring-table hook (licensed tables
  **[C]**); every normalised value stores method and table version.
* **AI extraction:** upload photo/PDF/CSV → extraction job → LLM vision adapter (Claude) returns rows
  (or CSV/text parser fallback) → each row matched to an athlete (name similarity both scripts + DOB +
  institution) with confidence → reviewer confirms/corrects every row → accepted rows become results.
* Web: calendar, competition page, result entry grid, verification queue, extraction review screen.
* Mobile: result entry for coaches/institution heads (offline queued).

## Detailed tasks
See IMPLEMENTATION_PLAN P12-T01…T08.

## Tests
* **Unit:** Glicko-2 against the published Glickman worked example; normalisation percentiles; row→athlete
  matching precision on fixtures.
* **API:** result without evidence is unverified; verification permissions; bulk verify; extraction job
  never creates results before confirmation; LLM adapter fake returns rows deterministically.
* **Component:** extraction review grid confirm/correct.

## Acceptance criteria
FR-CMP-01…06; 100% of extracted rows confirmed by a person before acceptance.

## Completion checklist
- [ ] T01 calendar  - [ ] T02 results/verification  - [ ] T03 bouts/Glicko  - [ ] T04 normalisation
- [ ] T05 extraction  - [ ] T06 web  - [ ] T07 mobile  - [ ] T08 tests green

## Known issues and next steps
* Real extraction accuracy (≥ 95% on printed sheets) is validated with real sheets in the pilot.
