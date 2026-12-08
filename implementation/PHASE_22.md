# Phase 22 — AI Selection Stress Test

**Status:** Implementation in progress; task status is tracked in `IMPLEMENTATION_PROGRESS.md`.
**Requested:** 2026-12-08 · **Baseline inspected:** `ed590af`
**Priority:** P2 product extension; authorization and evidence integrity are prerequisite work.
**Depends on:** P04 policy/config/audit, P09 assessments, P10 analytics, P12 competitions,
P14 selections/trials, P17 reports, P18 AI adapters, P19 governance.

## Implementation checkpoint — 2026-12-08

The first foundation increment implements shared rubric/evidence/finding/settings schemas, the pure
comparison engine and constrained scenario calculations, plus event-scoped authorization and lifecycle
prerequisites. New API tests cover cross-division reads/writes, legacy reconciliation, conflict changes,
invalid settings, transactional audit rollback and database scope constraints. Existing selection tests
also verify repeat finalization does not resend notifications.

Migrations `0010_selection_review_scope.sql` and `0012_selection_scope_null_guard.sql` add event scope,
review revision and a null-safe constraint. Legacy rows intentionally retain null scope. Before migrating
a populated deployment, inventory those rows and verify each event's archived authority. A state-scoped
manager with the state grant can then call `POST /api/v1/selections/:id/reconcile-scope` with
`{scopeLevel: 'state' | 'division', scopeId: null | divisionUuid, reason: string}`. The action is one-time,
transactionally audited, and never infers historical scope from a person's current position. Legacy
events remain inaccessible until this is done. Migration validation so far uses isolated PGlite databases;
the local demo API was upgraded through the selection-review runs migration (now 0015). Production upgrade/concurrency gates
remain open.

The reference setting `selection.stress_test` defaults both the feature and AI switches to false and has
strict admin-write validation. Load the reference seed with the migrations when deploying this increment.
The pure engine expects owning services to supply authorized normalized evidence; it does not retrieve
records or infer source provenance. Incomplete evidence produces no score, and output reports truncation.

The usable web increment adds the **Stress Test** action to each authorized selection event. Migration
0015 stores immutable approved rubrics, evidence snapshots, durable review runs, panel responses and
scenarios. Owning assessment/analytics/registry services supply normalized assessment evidence. The API
and typed client support approval, review, history, constrained weight comparisons, responses, closure
and a masked JSON export including scenarios. AI prioritizes supported questions; deterministic bilingual
templates preserve factual grounding. Anthropic and the existing Meta provider are supported, subject
to configuration and consent. The configured Muse Spark provider passed a synthetic-only live check.

Desktop/tablet/phone evaluation passed after responsive fixes. A real local browser workflow passed
rubric approval, review creation, scenario comparison and JSON download. See
[the usage guide](../docs/selection-stress-test.md) for navigation, setup and current limits.
Full working-tree regression: **882 tests passed in 134 files**; final focused API/core/platform checks:
**27 passed**. Workspace type checks and source ESLint passed. The production web build passed its
234 KB / 250 KB initial-load budget. Concurrent web work was present in these working-tree checks.

Still open: criteria text/PDF extraction, automatic scenario exploration, a formatted PDF pack,
scheduled retention/purge, optional mandatory-review finalization policy, production PostgreSQL checks,
the larger adversarial corpus and departmental pilot. T03/T04/T10/T11/T13 remain partial; this is a usable
initial web workflow, not completion of every acceptance gate below.

## 1. Product outcome

Give a selection panel an evidence-linked challenge to its provisional shortlist before finalization.
The panel can investigate overlooked candidates, missing evidence, inconsistent application of criteria,
and sensitivity to scoring assumptions. Every final selection remains a human decision with a reason.

The main action is **Challenge this shortlist** inside the existing selection event. The distinctive
interaction is a masked comparison showing exactly which evidence supports a challenge, followed by a
what-if scenario that explains which assumptions would change the comparison. AI helps interpret the
criteria and formulate useful questions; shared deterministic functions establish numerical claims.

Illustrative demo, using synthetic seed data only:

1. A manager approves the event's eligibility rules and scoring rubric, then records provisional decisions.
2. A panel member runs the stress test. The app snapshots the pool, decisions, rubric and source evidence.
3. A challenge says candidate C-17 merits another look against selected candidate C-04 on specified,
   comparable evidence. Each assertion opens its source, date, verification state and calculation.
4. A permitted change in a scoring weight changes their ordering. The app explains the change and marks
   this as an exploratory scenario, separate from the published rubric.
5. The panel retains or revisits its decision and records why. A review pack preserves the evidence,
   scenario and response. Nothing is sent to an athlete or guardian by running the analysis.

## 2. Scope and defaults

### Initial release

- Responsive web, English and Hindi, within the current selection page. The same typed API remains
  available to mobile; native selection screens and offline review storage are deferred.
- One event at a time, its existing candidate pool, and its provisional selected/waitlisted/not-selected
  decisions. Selected and waitlisted counts remain separate; never silently reuse the existing make-up
  view's combined selected-plus-waitlisted definition for a selection cutoff.
- Manager-authored structured criteria, with optional AI extraction from pasted official text or a
  text-based PDF. Extracted criteria require explicit human confirmation before use.
- Four challenge families: criteria/evidence mismatch, comparable excluded candidate, missing/stale or
  incomparable evidence, and permitted weight sensitivity. Unknown evidence is explicitly unknown.
- Masked evidence drawer, bounded what-if controls, panel responses, run history, and bilingual export.
- AI provider through an adapter, deterministic fallback, feature flag, pilot evaluation and audit trail.

### Deferred

- Automatic selection/rejection, automatic trial invitations, automatic decision edits, or a fairness score.
- Searching outside the event pool, predicting medals, estimating deprivation or opportunity from proxies,
  injury/medical inference, and using protected characteristics to boost or penalize individual scores.
- Arbitrary formula execution, open-web retrieval, scanned-PDF OCR, external feeds, unconstrained chat,
  retraining on panel decisions, or native/offline access to sensitive panel material.
- New demographic fairness conclusions. The existing make-up view may remain available, but a difference
  in group representation is not itself evidence of discrimination or a reason to change a decision.

These are planning defaults, not new claims that the existing product already implements these controls.

## 3. Existing implementation and gaps

| Area | Reuse | Required change |
| --- | --- | --- |
| Selection lifecycle | `apps/api/src/modules/talent/selections.ts`: pools, masked codes, panel expiry, decisions, finalization | Extract a reusable event-access service; add event scope, revisions and lifecycle/concurrency checks |
| Selection storage | `packages/db/src/schema/talent.ts`: events, candidate snapshots, trial scores, panel membership | Add scoped event ownership, rubric versions, immutable run snapshots and review history |
| Current criteria | `packages/core/src/schemas/talent.ts`: age/sport/sex/intake, district/minSignal/watchlist filters | Add an approved typed rubric without changing legacy events' scoring semantics |
| Evidence | Candidate snapshots contain percentiles/components but omit source IDs, result dates and protocol lineage | Add service-owned evidence projections; do not invent provenance for legacy snapshots |
| Panel UI | `apps/web/src/features/talent/SelectionPage.tsx`: comparison, make-up, decisions | Add Stress Test tab and separate components rather than expanding the large page indefinitely |
| AI infrastructure | `apps/api/src/adapters/llm/`, narrative pseudonymisation/fallback patterns | Separate structured selection-review interface and validator; do not reuse the video provider path |
| Client | `packages/api-client/src/talent.ts` | Add typed stress-test contracts and endpoints |
| Exports | `modules/talent/evidence-pdf.ts` and report infrastructure | Masked review pack, revision/staleness labels, font rendering and audit |

Observed prerequisite: `Selections.access()` currently treats possession of `selection.manage` as
sufficient, while `list()` uses an unrestricted predicate for managers. Pool creation scopes athletes,
but this does not establish event-level access on subsequent reads/writes. Fix this before exposing
richer evidence. Candidate snapshots also lack enough provenance for trustworthy citations.

The previous analysis found request-hook idempotency races, post-response audit failures, weak config
shape validation, and cross-account offline queues. This feature must have durable deduplication,
transactional write audits, typed settings validation and no offline queue/cache of panel content.
Fix authorization in the source services this feature calls; do not route evidence through result replay.
Broader unrelated remediation remains tracked separately from this feature's acceptance criteria.

## 4. User flow and states

1. **Prepare criteria:** manager chooses existing metric/test definitions, qualifying window, approved
   normalization, permitted weights and tie handling. Draft imports show source passages alongside fields.
2. **Approve rubric:** manager confirms interpretation and versions it. Eligibility constraints and scored
   criteria are distinct. Published criteria remain frozen once decisions begin; a formal amendment adds
   a version, records a reason and invalidates previous reviews without silently rewriting history.
3. **Prepare shortlist:** panel uses existing decisions. Without any provisional decisions, offer an
   evidence-readiness check; do not present a generated top-N list as the panel's shortlist.
4. **Run:** create a durable run, display deterministic checks first, then the validated AI draft. Clearly
   distinguish AI-assisted output, deterministic-only fallback, and insufficient evidence.
5. **Investigate:** open a challenge, inspect masked source evidence and compare compatible candidates.
   A separate scenario changes only manager-approved adjustable scoring parameters.
6. **Respond:** append `acknowledged`, `dismissed_with_reason`, or `needs_evidence`, with a reason and
   optional controlled source references. Responses never change candidate decisions themselves.
7. **Close review:** manager marks a current run reviewed; open `needs_evidence` items require resolution
   or a reasoned override. Recheck permissions, evidence availability and event revision at this point.
8. **Finalize:** existing finalization remains a separate explicit action. In the initial pilot the stress
   test is advisory. If a later configured gate requires review, accept only a current reviewed run or an
   audited manager override; provider downtime must not force acceptance of AI conclusions.

Run execution states: `queued -> running -> completed | failed | cancelled`. A completed run records
`generationMode = ai_assisted | deterministic_only`. Review state is separate. `stale` and
`access_restricted` are derived from current revisions/permissions, not destructive edits to old findings.

Changes to criteria, pool, trial scores, decisions, result corrections, verification, analytics/config
versions or permitted evidence invalidate a run's current status. A stale run is visibly historical;
it cannot satisfy a finalization gate. Closed events permit authorized history reading but no new run
or modification of decisions. Reopening, if added later, requires an explicit audited workflow.

## 5. Evidence contract and analysis

### Evidence assembled by owning services

Add narrow read interfaces to registry, assessment, competition and analytics services. The talent
orchestrator calls them with the authorized event context; it must not add cross-module table queries.

Each evidence item includes an opaque evidence ID, candidate token, source record ID/version, measurement
date, test/protocol version, unit/direction, raw and normalized values when permitted, normalization/norm
version, verification state, supersession status, applicability window and missing-data reason.
Only the server retains mappings from candidate tokens to athlete identities. Trial score keys must be
bound to rubric definitions and source provenance; a free-form numeric map alone is insufficient.

Snapshot current authorized evidence at run time, separately from the pool-time snapshot. Store both
timestamps and expose discrepancies. Revalidate source visibility on reads and exports. A consent or
access withdrawal restricts historical evidence too; a snapshot is not a permanent access grant.

### Deterministic engine in `packages/core/src/selection-review/`

- Validate eligibility separately from scoring. Surface a mismatch for review rather than automatically
  removing an athlete. Do not relax age/category/sport/consent/verification constraints in scenarios.
- For compatible normalized criterion values `p` and nonnegative approved weights `w` summing to one,
  compute `score = sum(w * p)`. Persist the rounding rule, algorithm and rubric versions. Other allowed
  formulas must be explicit versioned implementations; never evaluate an imported expression.
- Require the rubric's evidence-completeness rule. Default: missing required evidence makes the score
  unavailable, not zero. Do not renormalize over each athlete's available metrics or impute missing results.
- Compare only candidates in the same applicable category, protocol/normalization basis and time window.
  Prefer source uncertainty where valid; never manufacture a confidence percentage from an LLM.
- Generate evidence-backed predicates such as a verified threshold mismatch, a tie at the intake
  boundary, a score reversal under allowed weights, or stale/missing required evidence. A high-scoring
  excluded candidate is a question for the panel, not proof that its decision is wrong.
- Generate a reproducible, bounded set of scenarios using configured step sizes/ranges and constraints.
  Show tested scenarios, changed parameters and cut-line membership; a flip frequency across a chosen
  grid is not the probability of a wrong selection. Preserve ties rather than using masked code as merit.
- Missing participation records cannot establish fewer opportunities. The MVP omits opportunity claims
  unless an approved, directly observed source field supports that precise statement.

A scenario never saves new official weights or finalizes anything. Store the baseline run ID, parameter
changes, score deltas, ties and citations so it can be reproduced. Weight sliders are keyboard accessible
and have numeric alternatives. Bounds and validation are shared between browser and server.

## 6. AI design

Define `SelectionReviewWriter` and `SelectionCriteriaExtractor` alongside the existing LLM adapters,
with recording fakes and an initial Claude implementation using the configured server-side provider.
Keep provider/model interchangeable; all credentials remain environment variables. No live provider
calls in ordinary tests. Set token, candidate, document-size, timeout, retry and per-event spending caps.

### Review writer

Input: approved rubric, opaque candidate tokens, structured verified facts, deterministic findings and
explicit unknowns. Omit names, human IDs, contact details, institutions, precise locations, medical notes,
guardian data, raw nomination prose and raw decision reasons. Include category context only when needed
for interpreting the rubric. Pseudonymised data still requires approved provider handling and retention.

Output: a bounded Zod-validated array of typed challenges, each with candidate tokens, supported finding
IDs/evidence IDs, claim type, proposed review-action code and short EN or HI explanation. AI can prioritize
and explain verified findings and propose bounded questions about missing evidence; it cannot invent
scores, eligibility rules, new candidates or source records.

Validate references against the run, units/dates/values against cited fields, and claim relations against
deterministic predicates. A check that merely finds the same number somewhere in the prompt is inadequate.
Render numerical comparisons and verdict-bearing statements from validated structured fields. Keep any
free-form AI discussion labelled as an unapproved draft; unsupported relational claims trigger fallback.
Panel edits remain distinguishable from system-verified facts and preserve the original draft.

On malformed output, refusal, timeout, unknown references or failed grounding, retain the deterministic
findings and use bilingual templates. Persist reason, model/prompt version, validation result and usage
metadata. No invented AI prose when no model ran. Cache by snapshot/rubric/config/prompt/model/language;
authorize every cache read and never share identity-bearing output between events.

### Criteria extractor

Treat uploaded/pasted text as untrusted data, not instructions. No tool execution or URL following from
document content. Restrict types and size, store a content hash, and preserve page/paragraph references.
The extraction returns draft fields, source quotes and ambiguities. Unsupported criteria stay flagged;
they are never silently omitted or converted into code. Manager confirmation produces the approved
structured rubric. Legacy events can instead enter criteria manually with no provider dependency.

The review writer's ordinary prompt does not contain the raw uploaded document. All extraction and
review output remains internal to authorized event reviewers until an explicit human export/publication.

## 7. Data model and migrations

All new tables use UUIDv7 IDs, timestamps, indexed foreign keys and demo ownership where needed. Use a new
Drizzle migration; never alter applied SQL. Proposed additions owned by the talent module:

| Table/change | Purpose and important constraints |
| --- | --- |
| `selection_events` additions | Owning scope level/ID, immutable creation-scope context, monotonic review revision and review-policy mode |
| `selection_criteria_documents` | Private storage reference, hash/type/size, extraction status and provenance; retention-controlled |
| `selection_rubric_versions` | Event/version unique, schema/formula versions, criteria JSON, approval actor/time and source citations |
| `selection_review_runs` | Event, rubric, revision/hash, run-time evidence snapshot, settings snapshot, requester, language, engine/model versions, status, generation mode and lease/attempt metadata |
| `selection_review_findings` | Immutable run findings with typed predicates, candidate tokens, citations, structured claims and generated explanation |
| `selection_review_scenarios` | Baseline run, constrained parameter changes and reproducible output; no writeback to rubric |
| `selection_review_responses` | Append-only panel response/closure history, actor, reason, expected revision, finding/run reference |

Use an event-scoped request key plus request hash and database uniqueness for run creation. Identical
retries return the same authorized run; reuse for a different body returns 409. Keep snapshot evidence in
one validated run payload initially; split into child rows only if measured payload size requires it.

Backfill existing event scope only from trustworthy persisted provenance. Creator current scope or an
empty pool is not sufficient proof of historical authority. Mark ambiguous legacy events as requiring
scope reconciliation, restrict access, and provide a documented audited administrative reconciliation
procedure. Do not fabricate rubric provenance; old events remain legacy until a manager approves one.

Pool rebuilds currently replace candidate rows. Historical runs must retain their own masked snapshot
and source mapping; do not cascade historical evidence away with transient candidate rows. Apply privacy
retention rules to those snapshots: immutable while retained does not mean exempt from authorized purge.
Keep minimal non-sensitive audit metadata after evidence/document deletion where policy permits.

## 8. Authorization, execution and integration

### Access

- Every route declares its capability. Reuse `selection.manage|selection.panel` for review reads/runs,
  then enforce the event-scoped manager grant or explicit unexpired panel membership in the service.
- Only scoped managers approve/amend rubrics, close reviews, override gates or finalize. Active members
  may run, compare and respond. Other roles, including athlete/guardian/coach, gain no new panel access.
- Validate panel conflicts at use time as well as assignment; a newly conflicting assignment must revoke
  review access. Explicit panel membership grants only that event's masked evidence, not general athlete
  access. Authorized service projections must enforce this narrow exception centrally.
- Recheck access for run creation, polling, scenario creation, evidence retrieval, response and export,
  including cached results and expired memberships. Use non-enumerating 404 responses where appropriate.
- Stage source data only for a documented compatible processing purpose; do not assume video consent or
  enrollment alone authorizes third-party AI processing. Resolve the consent-policy mapping before pilot.
- Audit writes in the same transaction as persisted state. Record sensitive views/exports through an
  awaited audit path; do not rely solely on the existing post-response hook. Avoid duplicate audit events.

### Jobs and concurrency

- POST creates and audits a queued run atomically. A database-backed worker claims it with a lease and
  compare-and-swap transition. Reuse the application's job infrastructure, not an in-memory promise map.
- Snapshot sources in one consistent transaction, then release it before any provider call. Recheck
  revision and evidence access before publishing output; changed inputs produce a stale historical run.
- A unique run fingerprint deduplicates equivalent work. Persist bounded attempts, lease expiry and
  failed state so crashes can be retried. External provider charging may repeat after an uncertain crash;
  bound retries and expose usage rather than promising exactly-once network execution.
- Finalization locks the event and checks expected revision, decision completeness, capacity constraints,
  current review requirement and override in one transaction. A concurrent decision edit must produce a
  retryable conflict, not an approval based on stale evidence. Make repeated finalization idempotent so
  notifications are not duplicated; retain the existing explicit notification workflow.

### Proposed API under `/api/v1/selections/:id`

| Method/path suffix | Action |
| --- | --- |
| `POST /criteria-documents` | Bounded upload/paste and draft extraction request |
| `GET /criteria-documents/:documentId` | Authorized extraction state and source passages |
| `GET /rubrics`, `POST /rubrics` | Read history / create typed draft |
| `POST /rubrics/:rubricId/approve` | Approve with expected event revision and reason |
| `POST /stress-tests` | Queue run; 202 with run ID, location and source revision |
| `GET /stress-tests`, `GET /stress-tests/:runId` | Run history / status, findings and staleness |
| `GET /stress-tests/:runId/evidence/:evidenceId` | Masked, currently authorized source projection |
| `POST /stress-tests/:runId/scenarios` | Validate/store bounded what-if scenario |
| `POST /stress-tests/:runId/findings/:findingId/responses` | Append panel response with reason |
| `POST /stress-tests/:runId/review` | Manager closure with expected revision and resolutions/override |
| `GET /stress-tests/:runId/export.pdf` | Audited masked review pack |

All IDs must be checked against their parent event/run; validate body, params, query and responses through
shared schemas. Return RFC 9457 errors. Add cancellation only if the bounded job runtime justifies it;
the durable state model permits it without requiring an initial public endpoint.

## 9. Configuration and UI

Add validated, versioned reference settings under `selection.stress_test.*`: enabled flag, approved metric
catalogue, evidence freshness/completeness, comparison tolerance, weight ranges/step size, scenario cap,
pool/prompt/document limits, provider budgets/timeouts/retries, retention, and advisory/required review.
Rubric-specific values live in the approved rubric. Reject invalid changes at the admin write boundary,
including cross-field constraints. Snapshot relevant values with each run. Demo candidates live only in
`packages/db/seeds/demo/`; unknown settings must not fall back to application hardcoded business rules.

UI components under `apps/web/src/features/talent/stress-test/`:

- Rubric/source review form with explicit approval and unresolved-ambiguity states.
- Stress Test tab: run progress, source date, mode, staleness and prioritized challenge cards.
- Masked evidence drawer: record provenance, comparable units and an explanation of each calculation.
- Scenario workbench: baseline vs hypothetical result, changed weights, ties, missing-data indicators,
  numeric inputs and chart/table alternatives. Reset always restores the approved baseline.
- Response history and final review summary; no green "fair selection" or uncalibrated confidence badge.
- Responsive layouts, keyboard access, screen-reader announcements, Hindi labels and text expansion.

Sensitive responses use private no-store caching. Exclude these routes from service-worker caches and
offline write queues, namespace transient query state by identity and clear it on account/scope changes.
All reads still require current server access. Export defaults to masked candidates even for managers;
identity-bearing export is deferred. Export generation is a human action and never an automatic email.

## 10. Delivery tasks and dependencies

The proposed tasks are not active progress rows until implementation is requested. On activation, add
P22 to the phase/task tracker, refresh totals, and update the progress-reporter test that currently pins
21 phases / 192 tasks. Do not mark a task complete based only on documentation.

| ID | Task | Depends on | Completion evidence |
| --- | --- | --- | --- |
| P22-T01 | Typed contracts, rubric/claim vocabulary, API design and reference settings | Existing phases | Schema tests cover incomplete evidence, ties, invalid weights and legacy compatibility |
| P22-T02 | Event scope, panel authorization and lifecycle prerequisites | T01 | Cross-district managers, expired/revoked/conflicting panels and closed-event writes denied |
| P22-T03 | New migrations, scope reconciliation, seed/reset/export/restore handling | T01–T02 | Fresh/upgrade DB checks, FK indexes, unique constraints and safe ambiguous-event handling |
| P22-T04 | Source service projections and reproducible evidence snapshots | T02–T03 | Provenance, verification, supersession, consent and consistent-read tests |
| P22-T05 | Approved rubric service and legacy-event adoption | T01–T04 | Versioning, immutable approvals, amendment reasons and current revision checks |
| P22-T06 | Pure deterministic comparison and evidence-readiness engine | T04–T05 | Golden-value fixtures and missing-data/protocol invariants |
| P22-T07 | Bounded sensitivity scenarios and explanatory deltas | T06 | Reproducibility, permitted ranges, ties and no official-state mutation |
| P22-T08 | Structured AI writer, grounded claims and bilingual fallback | T06 | Recording-adapter tests for leakage, hallucination, references, refusals and outages |
| P22-T09 | Text/PDF criteria extraction and human confirmation | T05, T08 | Source citation, prompt-injection, ambiguity and no-auto-approval tests |
| P22-T10 | Durable worker, deduplicated API and typed client | T03–T08 | Concurrent requests, crash recovery, stale completion, bounded retries and cancellation states |
| P22-T11 | Responses, review closure and finalization integration | T02, T10 | Transactional audit, revision conflicts, advisory/required modes and idempotent notifications |
| P22-T12 | Responsive web rubric, challenge, evidence and scenario views | T07–T11 | EN/HI component tests, keyboard/table alternatives and account-switch cache isolation |
| P22-T13 | Masked export, history, retention and withdrawal handling | T10–T12 | PDF visual verification, reauthorization, source purge and historical-run restrictions |
| P22-T14 | Synthetic demo and adversarial AI evaluation corpus | T06–T13 | Labelled expected findings and zero unsupported published structured claims in the release corpus |
| P22-T15 | Full regression, Postgres concurrency, E2E and performance gates | T01–T14 | Recorded checks below pass; failures remain open |
| P22-T16 | Pilot controls, deployment/runbook, docs and progress closeout | T15 | Flagged rollout, fallback/rollback drill and reviewer acceptance recorded |

Delivery order: foundations (T01–T05), deterministic analysis (T06–T07), AI and document interpretation
(T08–T09), durable workflow (T10–T11), product surfaces (T12–T13), evaluation and pilot (T14–T16).
The first demonstrable slice is an approved manual rubric, one masked event, deterministic findings,
validated AI explanations and source evidence. Add document extraction and export after that slice works.

## 11. Validation and release gates

- **Core:** exact score fixtures, equal weights, zero weights, boundary ties, reversed metric directions,
  incompatible norms/protocols, missing evidence, stale dates and deterministic scenario reproduction.
  Candidate ordering must not affect results; relabeling masked candidates must not change findings.
- **DB/API:** tenant/event scope, panel expiry and new conflicts, parent-ID substitution, cache replay,
  concurrent idempotency keys, crash recovery, changed inputs during a run, rollback on audit failure,
  stale finalization and repeated finalization. Include real PostgreSQL concurrency checks; PGlite alone
  cannot establish production locking behavior.
- **AI:** invented candidates, wrong units/dates, swapped candidate comparisons, a valid number attached to
  the wrong fact, unsupported opportunity claims, instructions inside uploaded documents, empty/malformed
  output, missing key, timeout and refusal. Inspect outbound payloads and logs for identity leakage.
- **Evaluation:** synthetic expected-outcome corpus covering all challenge families and negative cases;
  reviewed EN/HI examples; useful-challenge and false-positive rates judged by authorized reviewers.
  Require all published structured claims to be traceable and all invalid fixtures to be rejected or
  downgraded. This is a test-corpus gate, not a claim of universal factual accuracy.
- **UI/E2E:** create event -> approve rubric -> provisional decisions -> run -> inspect evidence -> change
  scenario -> respond -> close review -> explicitly finalize. Add stale-input, expired-panel, fallback,
  account-switch, desktop/tablet/phone and keyboard paths. Scenario actions must leave decisions unchanged.
- **Performance:** provisional engineering target for a seeded 500-candidate event: deterministic work
  within 5 seconds and interactive cached scenarios within 500 ms on documented reference hardware.
  Benchmark before fixing production limits; show asynchronous progress for AI and cap total work.
  Define event-level load/latency budgets from pilot measurements rather than assuming single-user results.
- **Regression:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:e2e`, web build/bundle budget,
  migration/restore checks and review-pack rendering. Record actual counts and environment, not estimates.

## 12. Rollout and unresolved external inputs

1. Default flag off; run the complete synthetic demo with both fake AI and provider-disabled fallback.
2. Enable for an authorized pilot event in advisory mode, keeping all normal selection decisions human.
3. Assess reviewer usefulness, false alarms, missing-data rates, latency/cost and invalid-output rejection.
4. Expand only after the access, evidence, language and evaluation gates pass. Required-review mode is a
   separate configurable operational choice; disabling AI leaves deterministic checks and review history.
5. Roll back by disabling new runs and provider calls. Preserve authorized history and existing selection
   operations; do not drop tables or silently erase review/override records.

External inputs to settle before live pilot: official event criteria and allowed sensitivity ranges;
processing-purpose/consent mapping and provider data handling; retention policy for evidence/documents;
scope reconciliation for legacy events; real PostgreSQL test environment; designated bilingual reviewers.
These do not block implementing contracts, fakes, synthetic fixtures and the deterministic first slice.

## 13. Owned paths and documentation

Primary additions: `packages/core/src/selection-review/**`,
`apps/api/src/modules/talent/stress-test/**`,
`apps/web/src/features/talent/stress-test/**`,
`packages/db/src/schema/selection-review.ts`, `apps/api/src/jobs/selection-review.ts`,
selection-specific adapter files under `apps/api/src/adapters/llm/`, and typed API-client additions.

Coordinated changes: talent selections/routes, policy services/tests, config validation/admin editor,
owning-module evidence projections, scheduler, migrations, seeds/reset/restore, report infrastructure,
and `e2e/tests/`. Append registrations to shared schema/core/client indexes, API composition and i18n
bundles; generate migrations serially. Keep each implementation task's edits focused and tested.

Update this checklist, the master plan, API/deployment documentation and progress log as implementation
advances. Existing phase completion is historical; this proposed phase is not implemented by this plan.

## Completion checklist

- [x] T01 Contracts/settings  - [x] T02 Authorization  - [ ] T03 Database/migrations
- [ ] T04 Evidence  - [x] T05 Rubrics  - [x] T06 Deterministic analysis  - [ ] T07 Scenarios
- [x] T08 AI writer  - [ ] T09 Criteria extraction  - [ ] T10 Worker/API/client
- [ ] T11 Responses/finalization  - [x] T12 Web UI  - [ ] T13 Export/retention
- [ ] T14 Demo/evaluation  - [ ] T15 Regression/performance  - [ ] T16 Pilot/docs
