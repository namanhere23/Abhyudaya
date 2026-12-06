# Phase 02 — Shared core and i18n

**Priority:** P0 · **Depends on:** P01 · **Unblocks:** P03 and every module
**Owned paths:** `packages/core/**`, `packages/i18n/**`

## Objective and scope
Build the pure-TypeScript domain package used by the API, the web console and the mobile app, and the
shared English/Hindi string bundles. Nothing here touches the network or a database.

## Features implemented
* Role, scope-level, status and code types (the permission vocabulary; values that are business data — sports,
  tests, thresholds — are *not* here; they live in the database).
* UUID v7 generator (time-ordered, safe for offline creation).
* Permanent human identifiers: State Athlete ID `UPA-YY-NNNNNN-C` and Coach ID `UPC-YY-NNNNN-C` with a
  Verhoeff check digit; validator and formatter.
* Zod schemas for core entities (person name in both scripts, athlete, guardian, coach, institution, squad,
  enrolment, consent, result) shared by API validation and client forms.
* Date utilities: decimal age, DD-MM-YYYY IST formatting, relative-age quarter for a configurable cut-off,
  Indian digit grouping (1,00,000).
* Name normalisation: Devanagari → Latin transliteration (ISO-15919-lite), phonetic folding (sh/s, v/w,
  aa/a, ee/i …), Jaro-Winkler similarity — used by duplicate detection and bilingual search.
* `packages/i18n`: `en.json`, `hi.json`, typed key helper, interpolation and pluralisation helpers.

## Detailed tasks
| ID | Task |
| --- | --- |
| P02-T01 | Scaffold `@khel/core` (tsconfig, vitest, exports map) |
| P02-T02 | `codes.ts`: roles, scope levels, enrolment/case/verification statuses, progress statuses |
| P02-T03 | `ids/uuid.ts`, `ids/verhoeff.ts`, `ids/human-id.ts` |
| P02-T04 | `schemas/*.ts` Zod schemas + inferred types |
| P02-T05 | `time/*.ts`: age, IST format, relative age quarter, number format |
| P02-T06 | `text/transliterate.ts`, `text/similarity.ts` |
| P02-T07 | `@khel/i18n` bundles + parity check (every key in both languages, same placeholders) |
| P02-T08 | Unit tests for all of the above |

## Files and modules involved
`packages/core/src/{codes,ids,schemas,time,text}/`, `packages/i18n/src/`, `packages/i18n/locales/{en,hi}.json`.

## Expected outcomes
Importable, fully tested utilities with no runtime dependencies beyond Zod.

## Tests
* **Unit:** Verhoeff detects all single-digit substitutions and adjacent transpositions in 10,000 random IDs;
  UUIDv7 monotonic ordering; decimal age at boundaries (leap years); relative age quarter for 1 Jan and
  custom cut-offs; transliteration of common UP names ("राम कुमार" ≈ "Ram Kumar"); similarity ordering;
  Zod rejects missing guardian for minors; i18n key and placeholder parity.
* **Integration / E2E:** n/a (pure library).

## Acceptance criteria
* 100% of check-digit corruptions in the test set are detected.
* Searching "Asha" and "आशा" normalise to the same key.
* `en.json` and `hi.json` have identical key sets.

## Completion checklist
- [ ] T01 scaffold  - [ ] T02 codes  - [ ] T03 ids  - [ ] T04 schemas
- [ ] T05 time utils  - [ ] T06 text utils  - [ ] T07 i18n  - [ ] T08 tests green

## Known issues and next steps
* Transliteration is rule-based; a dictionary-backed improvement can come later without API changes.
* Next: Phase 03 database.
