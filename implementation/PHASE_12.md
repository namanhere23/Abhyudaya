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

## Differences from the plan
* Mobile entry lives in `apps/mobile/src/screens/CompetitionEntryScreen.tsx` with pure logic in
  `lib/competition.ts`, following the existing flat screen layout, instead of `screens/competitions/`.
  It is opened from More → Competitions. The phone gets approved competitions in the device window
  (`competitions.device_window_days`) and every sport's events from the reference pack.
* Extraction runs synchronously inside the upload request (a sheet is one page or a few). The job row
  still records status, rows and errors, so moving it to the background job runner changes no API shape.
* The PDF, photo and image reader is Claude (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) with structured
  JSON output. CSV and text sheets are parsed locally, and without a key only CSV and text are accepted
  (`unsupported_file`).
* Points from licensed scoring tables are a hook (`competitions.scoring_table`). Until a table is loaded,
  `normalised.points` stays empty and the percentile in category is the cross-event measure.
* Verification of competition results uses the existing `results.verify` capability. Calendar
  decisions use the new `competitions.approve`.

## Tests
* 469 passed / 0 failed (`pnpm test`, 63 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase:
  * Core: 10 tests. Glicko-2 matches Glickman's worked example (rating, RD, σ′ ≈ 0.059996) and the
    RD cap holds. Also covered: percentile in group for both directions, sheet parsing (English and
    Hindi headers, times, medals, title lines) and row matching precision on fixtures.
  * Adapter: 4 tests. The text reader works, and the Claude reader sends the structured-output request
    and maps refusals, max tokens and SDK errors.
  * API: 15 tests. Proposals and approval scope are covered, and results are refused for unapproved
    competitions. Entered results start unverified and become evidence_attached once evidence is
    attached. Also covered:
    * the consent gate, scope, and supersede corrections;
    * a single and a bulk verify, with skip reasons, and the Directorate-only rule for state-level and
      higher;
    * weights by verification state, normalisation, mirrored bouts and the Glicko recompute;
    * extraction never creating results before every row is confirmed, and private jobs;
    * the sync push of `competition_result`.
  * api-client: 1 test (URLs and methods).
  * Web: 4 tests. The calendar shows proposing for a coach, and the grid refuses incomplete rows.
    Extraction review confirms with the suggested athlete, rejects unmatched rows, and saves only when
    no rows are pending. The verification queue bulk-verifies and reports skips.
  * Mobile: 4 tests. Competitions appear in entry order, the write matches the server schema (decimal
    comma, missing and bad values), and the queued `competition_result` is stored locally at once.

## Completion checklist
- [x] T01 calendar  - [x] T02 results/verification  - [x] T03 bouts/Glicko  - [x] T04 normalisation
- [x] T05 extraction  - [x] T06 web  - [x] T07 mobile  - [x] T08 tests green

## Known issues and next steps
* Real extraction accuracy (≥ 95% on printed sheets) is validated with real sheets in the pilot.
* Licensed scoring tables (e.g. World Athletics points) need a licence **[C]**. The hook and the
  `tableVersion` field are ready.
* Talent signals (P14) consume the verification weights (`competitions.verification_weights`).
* Ratings are recomputed on demand (`POST /ratings/recompute`, `analytics.run`). A nightly schedule
  joins the job runner in P13.
* Competition entry on the phone is limited to results. Proposals, verification and sheet review are
  done on the web.
