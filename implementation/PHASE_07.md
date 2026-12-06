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
- [ ] T01 institutions/facilities  - [ ] T02 athletes + ID  - [ ] T03 coaches + ID  - [ ] T04 squads/enrolments
- [ ] T05 consent  - [ ] T06 QR/cards  - [ ] T07 duplicates  - [ ] T08 import  - [ ] T09 search
- [ ] T10 web  - [ ] T11 mobile  - [ ] T12 tests green

## Known issues and next steps
* Khel Sathi export import awaits department access **[C]**; the CSV path covers it.
