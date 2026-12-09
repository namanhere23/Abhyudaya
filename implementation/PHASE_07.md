# Phase 07 — Registry and identity (athletes, coaches, institutions)

**Priority:** P1 · **Depends on:** P04, P05, P06 · **Unblocks:** P08, P09, P12
**Owned paths:** `apps/api/src/modules/registry/**`, `apps/web/src/features/{athletes,coaches,institutions,squads,import}/**`,
`apps/mobile/src/screens/{athletes,coaches}/**`

## Objective and scope
Implement complete digital registration and profiles for athletes, coaches, institutions, facilities,
squads, enrolments, guardians and consent (PRD FR-REG-01…10), with permanent IDs, QR codes, duplicate
detection, bulk import and filter-based search.

## Features implemented
* **Institutions:** CRUD, type, LGD district/block, coordinates, sports, capacity, facility inventory
  (type, count, condition, last inspected) and the **Facility Index** computed from config-weighted
  `facility_requirements` per sport.
* **Athletes:** registration wizard (names in Latin and Devanagari, DOB, sex, photo, contacts, guardians for
  minors, home district, para classification, school/class, external IDs); a record cannot be saved without
  required fields and consent status; **permanent State Athlete ID** issued from a database sequence with
  Verhoeff check digit, never reused (IDs of merged/deleted records stay reserved).
* **Coaches:** profile, qualifications (e.g. NIS diploma), certifications with dates, employment type,
  experience years, sports, effective-dated squad assignments; **permanent Coach ID**.
* **Squads & enrolments:** squads with sport, age band, coaches, weekly timetable; enrolments with
  residential flag and status (active, on leave, transferred, exited with reason); transfers keep history;
  at most one active primary enrolment per sport.
* **Consent:** notice version, purposes (development monitoring, video, external sharing, guardian
  messages), method (paper + guardian OTP / digital OTP), withdrawal; `consentGate(athlete, purpose)`
  used by every capture endpoint.
* **QR codes & ID cards:** QR encodes a signed short payload `KP1:<humanId>:<sig>`; printable bilingual ID
  card (SVG/PDF) for athletes and coaches; scanning resolves offline from the local store.
* **Duplicate detection:** transliteration-aware name similarity + DOB + guardian phone + district; merge or
  override with a reason.
* **Bulk import:** CSV/XLSX templates for athletes, guardians, coaches, squads, enrolments; dry run with
  row/column bilingual error report; atomic commit.
* **Search:** filter-based athlete search (name/ID either script, sport, institution, district, age band, sex,
  status, squad, coach) and coach search (sport, district, qualification, employment type, experience).

## Detailed tasks
See IMPLEMENTATION_PLAN P07-T01…T12.

## Files and modules involved
API `modules/registry/{institutions,athletes,coaches,squads,enrolments,guardians,consent,qr,duplicates,import,search}.ts`;
web feature folders; mobile screens; i18n keys `registry.*`.

## Expected outcomes
Officials can onboard an institution end to end (PRD §10.8) on web; coaches can view and scan athletes on
mobile, offline.

## Tests
* **Unit:** facility index; duplicate scoring on 1,000 synthetic records with 5% seeded duplicates (recall ≥
  95%, precision ≥ 90%); QR payload sign/verify; import row validation.
* **API:** create athlete with/without guardian; ID uniqueness under concurrent creation; transfer keeps
  history; second active enrolment rejected; consent withdrawal blocks video capture; search filters and
  scope (district officer sees only their district).
* **Component:** registration wizard validation messages; search filter bar.
* **E2E (P20):** register athlete → print QR card → scan opens profile.

## Acceptance criteria
FR-REG-01…09 acceptance criteria as written in the PRD; no duplicate IDs statewide.

## Completion checklist
- [x] T01 institutions/facilities  - [x] T02 athletes + ID  - [x] T03 coaches + ID  - [x] T04 squads/enrolments
- [x] T05 consent  - [x] T06 QR/cards  - [x] T07 duplicates  - [x] T08 import  - [x] T09 search
- [x] T10 web  - [x] T11 mobile  - [x] T12 tests green

## What was delivered
* **API** (`modules/registry`): athletes (wizard input, guardians, enrolments, transfers, leave, exit,
  merge, profile view audit), coaches (Coach ID, optional sign-in scoped to the institution), institutions
  (Institution ID, facility inventory with inspection history, Facility Index), squads (timetable,
  effective-dated coach assignments), consent (guardian OTP, withdrawal, history, `gate()` used by training
  and assessment capture), signed QR and bilingual SVG ID cards, duplicate checks with reasoned override,
  search with cursor paging, and bulk import (CSV/XLSX templates, bilingual dry run, atomic commit) for
  athletes, guardians, enrolments, coaches and squads.
* **Web** (`features/registry`): athlete search with URL filters; a four-step registration wizard with a
  duplicate panel and consent by OTP; athlete profile (guardians, enrolment history and changes, consent,
  ID card); coaches list and profile; institutions with the Facility Index and a facility editor; squad page
  with coach assignment; spreadsheet import with a row-by-row report.
* **Mobile:** athlete profile from the phone's store; ID card scan (camera) or typed ID, resolved offline;
  attendance that shows athletes without development-monitoring consent but does not mark them.
* **Shared:** `allowsPurpose()` in `packages/core` so the device and server apply the same consent rule;
  every new string in English and Hindi.

## Differences from the plan
* Feature code lives in one folder per app (`apps/web/src/features/registry`, `apps/mobile/src/screens`)
  rather than the five web folders listed under owned paths, because the screens share forms and lookups.
* ID cards are SVG; a PDF is made with the browser's print dialog. Card printing at batch scale comes with
  reports (P14).
* Coaches have qualifications, employment type and experience. Dated certifications are not modelled yet.
* Athlete photos are stored as a URL field only; upload arrives with the storage adapter work in P10.
* The mobile app does not check the QR signature offline (the key stays on the server). The web lookup
  `/athletes/by-qr` does check it.

## Tests
* 254 passed / 0 failed in two consecutive full runs (`pnpm exec vitest run`); `pnpm typecheck` and
  `pnpm lint` clean.
* New this phase: registry API (athletes, enrolments and consent, places, import including 2,000 rows in
  about 22 s), duplicate scoring on 1,000 records (recall ≥ 95%, precision ≥ 90%), QR and consent helpers,
  api-client registry calls, the wizard rules, list filters, the wizard's duplicate and guardian steps, the
  import report, and offline scan and profile lookup.

## Completion checklist
- [x] T01 institutions/facilities  - [x] T02 athletes + ID  - [x] T03 coaches + ID  - [x] T04 squads/enrolments
- [x] T05 consent  - [x] T06 QR/cards  - [x] T07 duplicates  - [x] T08 import  - [x] T09 search
- [x] T10 web  - [x] T11 mobile  - [x] T12 tests green

## Phone-camera journey links

New athlete and coach ID cards and assessment score sheets encode a signed web link. After sign-in, the link opens the Journey tab for the person on the card. Athlete timelines combine enrolments, competition results, bouts, ratings, assessments and achievements available to that viewer. Coach timelines combine qualifications, appointments, squad assignments, achievements and authorized review periods. Undated qualifications remain undated. Private tracker readings stay in their consent-controlled tab.

Cards default to `https://abhyudaya-1.onrender.com/#/journey/<signed-card>`. The phone requests the homepage and the web app opens the journey after sign-in. Set `QR_WEB_ORIGIN` on the API when hosting the web app at another origin. Print cards from the deployed registry so their signatures and records match. Regenerate any cards that already encode localhost. Previously printed text-only codes still work in the in-app scanner. Reprint them to open a browser from the phone camera. Offline athlete lookup continues to use the roster on the device.

Verified the journey rollout with 961 Vitest checks, 32 browser checks, and independent barcode decoding of the rendered Asha Verma and Sunita Yadav demo cards. Both QR links resolved to the intended subject.

The hosted-link regression checks the printed destination against the link in the ID card tab. A clean phone browser session follows that destination through sign-in to the matching athlete or coach history.

## Known issues and next steps
* Khel Sathi export import awaits department access **[C]**; the CSV path covers it.
* Squads have no discipline group (for example sprints or throws) yet; add one if the coaching module needs it.
* Corrections to registry records through a request-and-approve flow (FR-REG-10) are scheduled for P19.
* Importing results and historical measurements comes with the assessment work (P09).
* Imported athletes arrive without consent. Consent must be recorded on each profile, by guardian OTP,
  before training or tests can be recorded.
* The new mobile screens are typechecked and their logic is unit-tested, but they have not been run on a
  device or in Expo Go. Camera scanning needs a real phone; native E2E is planned for P20.
* Web component tests were flaky under full-suite load because of Testing Library's 1 s wait. The shared
  setup now waits up to 5 s, and two full runs passed.
