# Sports Intelligence | Competition preparation and medal-target planning

**Implementation proposal · 8 December 2026 · repository baseline `aa64229`, including video coaching through `8919477`.** Intended for the Directorate product owner, performance analysts and the engineer implementing the next release. All phases below are proposed. This document is the deliverable for the design review.

## 1. The decision the product should help someone make

A division officer has six weeks before a meet and one fewer training venue than expected. “Can we win ten medals?” contains three distinct questions. How many medals could the delegation legally contest? Where do recent verified results put athletes within reach of a relevant standard? Which preparation commitments can the available people and facilities actually deliver? Answer them in that order. Ask for the competition and counting rules when ambiguous. A ten-medal target can be impossible even for a very strong squad.

Build a **competition planning workspace** with a conversational entry point. Its central artifact is a dated, reproducible plan with evidence, alternatives, open questions and accountable milestones. An officer can change a constraint and see precisely which opportunities survive. A coach can open a proposed action, see the measurement behind it and record whether the next assessment met its target. The selection committee retains the existing selection process.

| Decision-maker | Practical question | Product response and success measure |
| --- | --- | --- |
| Division/district officer | “Where should we spend the remaining camp slots?” | Compare feasible portfolios at the same evidence cutoff. Show covered event categories, qualified reserves, unfilled slots and binding constraints. |
| Coach/trainer | “What should my squad check next, and by when?” | Give each action a comparable baseline, dated retest or verification step, evidence link and owner. Track completion and change in the same unit. |
| Performance analyst | “Is this shortlist driven by stale or provisional evidence?” | Show measurement date, sample coverage, verification, comparison group and norm version. Removing a source reveals which conclusions depend on it. |
| Development authority | “Who is being overlooked because their district tests less often?” | Separate evidence gaps from performance gaps. Compare assessment coverage across permitted cohorts and propose targeted measurement opportunities. |
| Administrator/facilities lead | “What breaks if a venue closes for a week?” | Remove confirmed slots, rerun, identify displaced actions and compare feasible alternatives. Any booking remains a local operational decision. |
| Competition committee | “How many distinct medal opportunities are we discussing?” | Show the counting unit, entry caps, eligibility evidence, same-athlete conflicts, unsupported event formats and alternative entries. Mask candidate identity by default. |

**Scope decision.** Ship individual, measured events first, one approved upcoming competition and its sport per plan. Support both directions of performance, multiple event categories, a target medal count, constrained practice/retest slots, alternative entries and follow-up reviews. A future multi-sport games edition needs a series/edition entity linking multiple calendar records. For head-to-head, team, relay, para classification with missing eligibility rules, or events with unknown scoring, show historical evidence where authorized, identify the missing rules and withhold portfolio claims for those categories. Expand one sport format at a time.

**Priority.** First release = grounded opportunity analysis, evidence gaps, scenario comparison, English/Hindi conversation, review, tracking and governed PDF. Pilot behind a second flag = validated event-specific medal distributions. Later possibilities = team/bracket simulation, bookings and multi-competition season planning, each requiring its own data contract. A chat-only prototype could summarize athletes quickly, but could not enforce quota arithmetic or reproduce a decision. A generic vector database adds little to structured, effective-dated measurements. Use typed reads, existing infrastructure and a bounded solver.

## 2. Repository evidence and data inventory

The React/Vite web console and Expo mobile app call one Fastify API using `@khel/api-client`. `@khel/core` owns shared Zod schemas, maths and rules. Drizzle targets PostgreSQL and embedded PGlite. An in-process scheduler already handles analytics, talent and reports. The web uses route capabilities, TanStack Query/Table, ECharts, shared components and bilingual strings. Release the workspace on web, responsive down to a phone viewport. The native app continues to supply measurements through its existing offline engine. The planner sees committed server data as of its run. Display data freshness when a coach has recently synced. [Stack decision](docs/adr/0001-stack.md) · [sync protocol](docs/adr/0002-offline-sync.md) · [API composition](apps/api/src/app.ts) · [route registry](apps/web/src/app/routes.tsx)

| Domain and relationships already present | Derive using existing services or a new narrow read in the owning module | Additional evidence required |
| --- | --- | --- |
| Registry and geography. Athlete → effective enrolment → squad/institution → district/division. Squad-coach assignments, timetable, sport, date of birth, sex, consent and classification. | In-scope active cohort, known training context, age at published eligibility cutoff. Membership of the delegation needs an explicit rule, since home district and training institution can differ. | Organizer eligibility, entry deadlines, opt-in/availability, event-specific exclusions and delegation rule. Unknown eligibility stays pending. |
| [Competition schema](packages/db/src/schema/competition.ts). Competition → one sport, level, stream, dates, age categories. Results → competition, sport event and athlete, with optional performance, unit, round, rank, medal, wind, field size, verification and correction chain. | Historical comparable finals, verified podium marks and dates, legal maximum opportunities *once rules are supplied*. A field-size number alone cannot identify every opponent. | Edition event program, award/tie rules, quotas, schedule, field completeness, timing/conditions, published standards with provenance. Team/bracket formats also need team identity/draw and their own counting contracts. |
| [Registry event definitions](packages/db/src/schema/registry.ts) carry unit, higher/lower direction and optional related assessment test. [Assessments](packages/db/src/schema/assessment.ts) and [analytics](packages/db/src/schema/analytics.ts) carry test versions, methods, append-only results, norms, scores, progress, benchmarks, maturity estimates and quality findings. | Age/sex percentiles, conditional progress, performance gaps and measurement recency. Preserve status, method, norm version and provisional labels. A related 50 m assessment can explain preparation for 100 m. Only comparable 100 m performances establish a 100 m race gap. | Explicit equivalence/conditions policy, same-event mark, sport-specific recency and evidence thresholds approved by analysts. |
| Training sessions, attendance and effort. Institutions have capacity and facilities with inventory, condition and inspection history. | Attendance coverage, practical retest windows, inspections needing confirmation. Facility Index describes provision. | Dated bookable slots, coach availability/qualification for task, venue closures, costs, travel/transition time and any approved load limit. An input the officer supplies remains an assumption until confirmed. |
| Talent signals, trials, nominations and masked selection pools. Goals, milestones, athlete history, dashboard KPIs and intervention outcome summaries exist. | Context for explaining a performance change, suggested next assessment, lawful deep links to existing workflows. Screening flags and historical associations warrant investigation. | Evidence for a causal training effect or medal uplift; competing priorities agreed by the authority. Keep clinical information and private coach evaluations outside planning inputs. |
| Competition history includes bouts and Glicko-2 ratings. Demo generation creates historical district athletics and wrestling meets, U18 result rows, variable verification and dated simulated performances. | A dynamic demo with real joins and a visible sparse-data case. | A future approved meet, an edition program, compatible reference marks and scheduling constraints for the demo. Synthetic cohorts cannot validate a real medal predictor. |

**Reuse boundaries for the engineer**

- Use `CompetitionCalendar.get`, scoped registry reads, assessment verification, `testGap` and the athlete-insights history/goals services as building blocks. Preserve the benchmark basis of committee standard versus percentile-derived norm. The opportunity comparator needs event-level performance facts separately. [Calendar](apps/api/src/modules/competition/calendar.ts) · [benchmark logic](apps/api/src/modules/analytics/benchmarks.ts) · [athlete history](apps/api/src/modules/athlete-insights/history.ts)
- Add batched projections to owning modules. Do not call background population scans from a request. In particular, `TalentRunner.facts(..., [])` currently omits the athlete filter when the array is empty. Short-circuit empty scopes before *any* repository call. Existing masked selection access, including audited unmasking, is a boundary to preserve. [Talent facts](apps/api/src/modules/talent/signals.ts) · [selection access](apps/api/src/modules/talent/selections.ts) · [policy service](apps/api/src/policy/service.ts)
- Use scoped facility summaries, chart/table equivalents, bilingual PDF components, and export approval/download logic. A planner must check its own scope even when a user can see a competition statewide. [Facility monitor](apps/api/src/modules/facilities/service.ts) · [chart components](apps/web/src/components/charts) · [report document](apps/api/src/modules/reports/document.ts) · [export service](apps/api/src/modules/exports/service.ts)
- Existing Claude paths cover narratives and result sheets. MediaPipe supplies browser pose landmarks. The latest video module already calls Meta with `META_API_KEY`, JSON output, timeout and Zod parsing for push-up coaching. Its environment has `META_COACHING_MODEL`, default `muse-spark-1.3`. This is the checked-in setting. Keep that path stable and introduce an independently configurable planner model. Reuse the narrative grounding/pseudonymisation lessons and improve on number-only checks by binding subject, metric, unit and period. [Video Meta integration](apps/api/src/modules/video/coaching.ts) · [environment](apps/api/src/env.ts) · [narrative checks](apps/api/src/modules/narratives/service.ts)
- Baseline tracking lists 21 completed phases and 192 tasks. The P21 table records 814 passing tests and later video notes record a full run of 822 plus focused checks. Capture a fresh baseline before implementation. Real PostgreSQL concurrency and real-device validation are documented gaps. [Progress](IMPLEMENTATION_PROGRESS.md) · [engineering rules](AGENTS.md) · [final report](FINAL_REPORT.md)

## 3. What the first report calculates

**Define the unit first.** An award category is (competition, event, official age band, competition sex/classification class, award rule). Count one podium award per eligible individual entry per category. A heat and a final for the same entry count once. Two athletes in one event can yield two medals when the official quota and award rules permit it. Exclude team events from individual totals. A regional target concerns the represented delegation under the chosen membership rule. If any relevant category or rule is incomplete, label the analyzed subset and leave the overall ceiling unknown.

**Legal ceiling.** For each verified category, cap potential awards by podium places, eligible distinct entrants and delegation entry quota. The sum of those per-category caps is a loose upper bound. Tighten it by scheduling distinct entries jointly with athlete entry limits and overlapping finals. Distinguish a proven upper bound, a feasible allocation found, and a forecast. If a proven ceiling is below the target, show the exact deficit and the rules responsible. If a search times out, a low incumbent alone cannot establish impossibility.

**Comparable evidence.** Freeze a cutoff. Use active, non-deleted, non-superseded verified final performances available by that cutoff. Deduplicate by entry/category, require matching rules, comparable units/methods, event, level, eligibility class and measurement conditions. Where data lacks a reliable timestamp for when verification/correction became known, take a prospective snapshot and exclude that record from retrospective backtests. For an official standard or a complete historical comparable final, compute `shortfall = directionSign × (reference − athleteMark)`, with +1 for higher-is-better and −1 for lower. Positive means behind. Show a signed gap in original units, reference source/date, number of meets, data quality and whether the reference represents qualification or a historical podium. A missing third-place row cannot be reconstructed from the third-best in-scope athlete. Require a documented complete source or authorized published mark. Keep competitor identities outside the plan.

**Priorities.** Use visible evidence tiers: meets the reference, within configured measurement tolerance, further from reference, or evidence needed. Verify same-method repeatability before applying a tolerance. Break ties by evidence freshness then stable masked code for display, and label equivalent candidates. Show an athlete's strongest *measured* event, largest relevant gap and confidence in comparability. Give verified event results precedence. Show assessment trends and maturity context alongside tiers. Never downgrade an athlete solely because data is absent. Keep a separately budgeted evidence-collection track for under-tested groups.

**Resource scenarios.** Use discrete dated coach/venue slots and proposed actions: confirm an entry, verify a mark, run a comparable assessment, or hold a coach-reviewed preparation session. Each candidate action has required resources, duration, deadline, linked event and evidence, and an approved action template. Specify hard constraints for availability, authorized coach, venue suitability, capacity, athlete/coach/venue overlap, deadline, travel buffer where supplied and entry limits. Use integer minutes and integer cost in paise. Unknown required capacity yields “needs confirmation”. Budgeted scenarios require documented costs. Keep entry allocation and training allocation distinct: a new practice slot can cover an action but cannot raise an athlete's measured performance.

For a small cohort, use bounded deterministic branch-and-bound over eligible entries/slots with stable iteration order. Start with a feasible greedy incumbent. Prune when a relaxed remaining-capacity bound cannot beat it. First maximize distinct eligible entries meeting the chosen evidence tier with feasible preparation, next cover outstanding high-priority verification actions, finally minimize cost or travel among ties. Expose objective order and configurable development-slot reservation. Offer baseline, preparation-focused and coverage-focused alternatives with changed assumptions highlighted. On budget exhaustion return the best feasible plan, upper bound and search status. Never label an unproven optimum optimal. Return violated constraints for a failed proposal and test single relaxations to explain a bottleneck. This is a local sensitivity check, not a claim of a minimal conflict set.

**Worked UI example, illustrative arithmetic only.** Suppose the officer enters ten medals and confirms two individual finals, each allowing two delegation entries and three podium awards. Even with four available athletes and no timetable conflict, the ceiling for this *complete* program is four. Display “At most 4 under these rules; target exceeds the ceiling by 6.” Opening another practice slot might allow one more retest. The ceiling stays four. For a 100 m athlete with a verified 12.20 s mark against a 12.00 s historical bronze, display “0.20 s behind historical bronze”, its source and a retest milestone. This example belongs in tests and design review only. The live demo reads all values from the database.

**Milestones and evidence value.** Each action carries baseline, desired check, due date, owner position, relevant test/event and evidence IDs. KPIs include verified eligible entries / declared entry quota, comparable fresh marks / eligible candidates, confirmed resource minutes / requested minutes, and completed / due milestones. Print numerator, denominator, as-of date and missing count. A zero denominator yields unknown. Estimate the value of collecting a missing measurement by rerunning optimistic and conservative eligibility/coverage assumptions. Prioritize the check if those branches would change the allocation. This identifies a decision worth investigating without imputing performance. Refresh compares previous and new versions and explains changes from new evidence, revised assumptions or changed policy.

## 4. Optional forecasting pilot

Treat the forecast as a separately deployable research capability. Start with individual timed or measured finals with reliable opponent-field data. Collect verified entrants, non-medallists, withdrawals, field strength, award rules and comparable pre-meet performance history. Distinguish known withdrawal, finished off podium and missing outcome. Store data provenance and lawful permitted use. If the opponent field or comparable archive is incomplete, publish readiness and a precise data request.

1. Fit a transparent baseline on prior editions (historical medal rate by event/level with partial pooling for sparse classes). For a challenger, fit pre-meet expected marks using a recent performance baseline and empirical within-athlete residual spread shrunk toward the event cohort. Preserve direction, event-specific timing method and known conditions. Document model coefficients, training period and dataset version.
2. Simulate an **entire field** per event. Draw meet-level condition effects, athlete-level effects shared across their entries and event residuals from the fitted model. Rank simulated marks with organizer tie and podium rules. Count distinct delegation awards in each run. Estimate per-entry podium probability, distribution of total medals and frequency of reaching the target. Correlated entries share draws. Publish seed, draw count, forecast horizon, quantiles, run-to-run Monte Carlo error and candidate assumptions. Forecast intervals describe outcomes under the model; calibration confidence intervals describe uncertainty about model quality.
3. Use prior meets for training, later complete meets for calibration, and untouched subsequent meets for evaluation. Roll the cutoff forward by competition edition and keep all rows of an edition together. Fit norms, features, calibrators and residuals using training-time information only. Exclude demo data. Compare Brier score, log loss, reliability plots by predicted band, portfolio interval coverage and performance by sport/sex/age and cohort size. Bootstrap whole meets for uncertainty. Compare to the simple baseline and publish failure cases. [Rolling-origin evaluation](https://otexts.com/fpp3/tscv.html) · [probability calibration](https://scikit-learn.org/stable/modules/calibration.html)
4. Before opening the holdout, analysts register minimum independent meets, subgroup counts, maximum calibration error, coverage tolerance, baseline improvement and validity window in a versioned policy. A missing threshold, small holdout, unsupported subgroup, failed metric, drift, expired approval or withdrawn source yields `unavailable(reason)`. Require analyst and Directorate sign-off on the evaluation artifact before enabling a model for the exact event family and horizon. Revalidate on the next rolling window. Demo simulations may illustrate method only with a visible synthetic label. The main demo exercises abstention.

## 5. Application and trust boundaries

```mermaid
flowchart LR
  UI[Web planning workspace] --> Client[Typed API client]
  Client --> Guard[Fastify auth, flags, scope, purpose]
  Guard --> Plan[Strategy service]
  Plan --> Readers[Scoped reads in owning modules]
  Readers --> DB[(PostgreSQL or PGlite)]
  Plan --> Core[Pure evidence, allocation and comparison]
  Plan --> Store[(Plans, evidence and versioned runs)]
  Plan --> Gate[Minimised facts and allowed intents]
  Gate --> Meta[Meta adapter on API server]
  Meta --> Check[Schema and evidence validator]
  Check --> Plan
  Plan --> Export[Governed report and PDF]
```

```mermaid
sequenceDiagram
  actor U as Officer
  participant W as Workspace
  participant S as Strategy service
  participant D as Domain readers
  participant M as Meta
  U->>W: Choose meet and ask for a target
  W->>S: Interpret question in current plan context
  S-->>W: Typed objective or clarification choices
  W->>S: Confirm objective and assumptions
  S->>D: Read authorized facts at cutoff
  D-->>S: Evidence with provenance and gaps
  S->>S: Validate eligibility, count, solve and persist run
  S->>M: Approved anonymised claim handles for optional explanation
  M-->>S: Ordered claims and action references
  S-->>W: Validated report or local bilingual rendering
  U->>W: Close a venue for a week
  W->>S: Confirm scenario change based on run
  S-->>W: New run, displaced actions and reasons
```

**Orchestration.** Keep the server in control of a fixed operation registry: resolve competition, set target, restrict event, change resource, explain evidence, compare runs, propose milestone and refresh. The client passes selected in-scope entities via typed controls. Resolve ambiguous references locally using scoped lookups or ask the user to select from returned candidates. Map “my region” to the position's authorized scope. MVP natural-language grammar supports common English/Hindi objectives, dates and capacity changes. A deterministic intent parser and form work with no credential. Meta can interpret sanitized language and select explanatory claims. A conversation turn cannot execute a write. The UI previews the resolved diff before saving a new revision.

**Meta boundary.** Configure server-only `META_API_KEY` and new optional `META_STRATEGY_MODEL` in `env.ts` and the blank-key example. Use the existing fixed Meta HTTPS endpoint and allow a separately configured model, with a documented server-side fallback model setting drawn from the current Meta configuration. Verify model availability with synthetic data in staging. Inject a fake transport for tests. Separate planner request budget, concurrency cap and circuit breaker from push-up coaching. Keep the planner usable when either the model or optional outbound permission is unavailable.

Treat user text, pasted material, athlete notes, prior turns and provider output as untrusted. Local picker replaces entities with request-scoped handles. For cloud intent parsing send only recognized safe vocabulary, operator tokens, units and bounded literal constraints. If residual free text cannot be safely minimized, keep it local and clarify using the form. For composition send only purpose-approved coarse facts, opaque claim handles, language, allowed action templates and allowed references. Suppress rare cells, names, DOB, direct IDs, video, notes, medical details, unrestricted prior chat and partner data with incompatible rights. Require an approved processing path for any residual identifiable input or disable the remote step. No database credentials, SQL, URLs, arbitrary tool invocation or cross-plan memory in the model contract.

**Grounding contract.** Core emits typed claims binding subject, event, period, metric, unit, direction, source IDs and permissible qualifiers. Meta returns JSON of the form `{intent?, sections:[{titleKey, orderedClaimIds, actionIds, connectiveKey}]}`. Validate allowed keys, known handles, allowed section/claim/action relationships, language and bounded list sizes. Render exact numbers, names, comparisons and action language locally using i18n. Only allow curated connective keys. This permits conversational organization while preventing a valid number from being reassigned to the wrong athlete or turned into a cause. Explanations follow the provenance chain from action → rule → claim → source. On malformed output, refusal, timeout, exhausted token budget, provider 429 or 5xx, return the same facts with the local renderer. Honor retry-after within a bounded worker budget, cap attempts, redact errors and record a fallback reason. Never let an AI failure roll back a completed analytical run.

**Authorization contract.** Seed `strategy.view`, `strategy.plan`, `strategy.review` and `strategy.export` separately. Pilot defaults: coach own squad and institution head own institution can view/draft; district/division officers and directorate can view/draft/review in existing scope; exports limited to those officers with existing export grants. Analyst access uses `sports_scientist` with aggregate-only views by default. Committee members use existing masked selection views unless explicitly granted planner access with equivalent masking and scope. Other roles default denied. A planner grant never expands source capability or bypasses consent. Resolve current position, purpose, role, membership and both planner/source grants for list, search, facts, jobs, cached pages, share/review, download, drill-through and comparison. No inferred “regional officer” role.

Initial plans are private to the author position/user. Explicit submit permits an authorized reviewer in the same or enclosing scope. A reviewer must meet every source requirement; withhold the run if the whole materialization cannot safely be shown. Deny self-approval. A coach can open an authorized assigned milestone projection only, scoped to their own squad, without reading the officer's full plan. Aggregate suppression must also apply to subtraction/differencing across scenarios and exports. Redact complementary cells and suppress the comparison if necessary. Recheck consent on open and before each outbound call/export. Suppress or invalidate derived snapshots on transfer, correction, consent withdrawal or erasure; retain an audit pointer according to governance policy. A cached authorization fingerprint accelerates rejection, never grants access on its own.

## 6. Storage, APIs and report contract

Use a new `strategy` module. Domain tables retain their existing owners. Owner-side batch readers accept an authenticated position, scope predicate, cutoff and transaction handle. They return typed DTOs with explicit completeness flags. Capture inputs in a short consistent read transaction, persist a scoped immutable evidence version, then release the transaction before search, PDF generation or external calls. Compute current eligibility separately from the historical cutoff so withdrawn access always wins.

| Proposed strategy-owned table | Key columns and invariants |
| --- | --- |
| `strategy_plans` | UUID v7, owner user/position, scope level/id, competition FK, current revision, lifecycle, archived/deleted time. Index owner/scope, competition. |
| `strategy_revisions` | Plan FK, revision number, parent revision, label, typed objective/program/constraints JSONB, assumptions with source, confirmation state, author/time. Unique (plan, revision). Branches share an immutable base. |
| `strategy_runs` | Revision FK, creator, request key, canonical input hash, as-of, engine/config/norm/model versions, policy fingerprint, seed, status, attempts, lease and expiry, progress, report JSONB, fallback reason. Unique (revision, request key). Index queue status/lease and revision. |
| `strategy_evidence` | Run FK, local evidence handle, purpose, subject/source type and ID, source version/time, approved facts, units, verification, lineage hash. Unique (run, handle), index (source type, ID), subject and run for revalidation/purge. Never store raw medical notes or prompts. |
| `strategy_milestones` | Approved run/action FK or validated action handle, owner position, optional athlete reference, metric/unit/baseline, target, due date, status, measured source ID, version. Unique (run, action). Preserve measurement provenance. |
| `strategy_reviews` | Revision/run, decision, reviewer, timestamp, structured reason and approved assumption hash. Decisions immutable. Approval expires when inputs or scope change. |

Apply `created_at/updated_at`, indexed FKs and demo markers per repo convention. Use explicit enum checks, cross-entity validation, unique constraints, optimistic versions and a forward-only generated migration. New tables start empty. Seed admin-editable policy/rules/templates separately from synthetic people/meet data. Validate new settings before enabling a flag; default to disabled when settings are absent during rolling deployment. Archive plans with soft deletion, expire raw run payloads via configurable retention and audit deletions. Cover all added tables in demo reset, governed portable export, restore and erasure. The full-export implementation enumerates the schema: inspect classification, allowed columns and manifest behavior before adding tables. Add a versioned model registry/evaluation artifact table only when the forecast pilot starts.

**Proposed REST contract.** All routes below have prefix `/api/v1/strategy`, Zod params/query/body/response schemas, typed client methods, required capability, subject/scope checks and audit settings. Use opaque cursors, bounded sizes and RFC 9457 problems with `errorId`. Use local calendar dates for events and UTC timestamps for system events.

| Route | Body/query → successful response | Gate |
| --- | --- | --- |
| GET /options | scoped search, kind, cursor → safe competition, event, venue or scope choices | view |
| POST /plans · GET /plans · GET /plans/:id | create with competitionId, scope, language and target → 201 plan/version; paged list/detail only for authorized plans | plan / view |
| POST /plans/:id/turns | text or selected intent, baseRevision, selected handles, language → clarification choices, explanation referencing a run, or proposed typed patch; no mutation of objective | view, plus plan for proposed edits |
| POST /plans/:id/revisions | parentRevision, expectedPlanVersion, allow-listed patch and confirmed assumption sources → 201 new revision and plan version | plan |
| POST /plans/:id/runs | revisionId, asOf and request key → 202 runId/status URL; replay returns same run | plan |
| GET /plans/:id/runs/:runId · GET /plans/:id/evidence/:handle | pending/ready/degraded/failed/invalidated status and safe report; evidence lookup requires runId query and active access to that source | view |
| GET /plans/:id/compare | leftRunId, rightRunId → matched category/action changes, deltas, causes, cutoff/config differences and comparability warnings | view both |
| POST /plans/:id/reviews | submit, approve or return; runId, expected version, structured reason → review state and version | plan to submit, review to decide |
| GET /milestones · PATCH /milestones/:id | authorized task projections; expectedVersion, status, optional measured source → updated task; measured completion requires comparable verified evidence | view / plan or assigned owner with plan capability |
| POST /plans/:id/exports · GET /plans/:id/exports/:requestId | approved run, language, reason → governed request/status; download only once current access and existing export approval requirements pass | strategy.export + data.export |

Create revisions inside a transaction guarded by plan version. Return 409 on a competing edit and show a rebase/branch choice. Same idempotency key with different payload returns 409. A second reviewer cannot decide an already decided version. Submitting an approved plan again cannot duplicate milestones. Resolve nested identifiers against their parent plan. Conceal inaccessible IDs consistently. Use 422 for incompatible units/constraints, 429 for budget limits, and a normal ready report with unknown fields for valid sparse data. Failed analytical computation never produces an apparently complete report. Feature disabled routes return the project's consistently chosen unavailable response and disappear from navigation.

**Serialization sketch** (proposed wire types, implement as strict Zod discriminated unions in `packages/core/src/schemas/strategy.ts`). Foreign identifiers below are server-validated. Every nullable output has an explicit reason code. Array bounds, enum allowlists, ISO dates, UUIDs and finite numeric validation belong in the schema.

```ts
type Fact = {
  id: string; subjectHandle: string; metric: string; eventKey: string;
  value: number; unit: string; observedOn: string; evidenceIds: string[];
};
type Forecast =
  | { status: 'unavailable'; reason: string; requiredInputs: string[] }
  | { status: 'validated'; modelVersion: string; horizonDays: number;
      expectedMedals: number; targetProbability: number; interval: [number, number];
      intervalLevel: number; draws: number; evaluationId: string; evidenceIds: string[] };
type Action = {
  id: string; templateKey: string; ownerPositionId: string | null; dueOn: string;
  subjectHandle: string; slots: string[]; metric: string; unit: string;
  baselineFactId: string | null; target: number | null; evidenceIds: string[]; ruleVersion: string;
};
type ReportV1 = {
  schemaVersion: 1; planId: string; revisionId: string; runId: string; asOf: string;
  target: number; countingRule: string; programComplete: boolean;
  ceiling: number | null; ceilingReason: string; feasibleEntries: number;
  searchStatus: 'proven' | 'bounded' | 'insufficient'; forecast: Forecast;
  facts: Fact[]; actions: Action[]; opportunityRows: Opportunity[]; constraints: ConstraintResult[];
  gaps: MissingEvidence[]; assumptions: Assumption[]; kpis: Kpi[]; provenance: RunManifest;
  narrative: { mode: 'meta' | 'template'; sections: Section[]; reason?: string };
};
```

`Opportunity` = masked subject + category, eligibility, comparable current/reference fact IDs, signed shortfall, evidence tier and reasons. `ConstraintResult` = rule, limit, used, unit, affected action IDs and binding status. `MissingEvidence` = affected scope, reason, owner, next check and deadline. `Assumption` = typed key/value/unit, scope, effective dates, source and verification state. `Kpi` = definition version, numerator/denominator or scalar, unit, period and missing count. `RunManifest` = input/config/norm/engine versions, hashes, cutoff, freshness, solver seed/bound, policy fingerprint and suppression reason codes. `Section` references allowed claims/actions and an i18n title. Evidence detail has authorized source label, measurement date, method, source link and scope-safe excerpt. A complete-coverage ceiling of zero is valid. Unknown uses null plus reason. Keep predicted, observed, administrative and hypothetical values visibly distinct in API, screen and PDF.

**Execution.** Lease jobs atomically with an expiry and per-scope concurrency limit. Start with a single strategy worker tick in the existing scheduler, isolated with its own error boundary and kill switch. Use small batches, wall-time and search-node budgets, cancellation/expiry checks and leases renewed by the worker. Commit a ready report only if lease ownership, revision status and permissions still hold. Recover expired leases with bounded attempts. Store analytical output before attempting optional composition. Keep job progress pollable if the browser closes. Count queries per owner module, chunk large IN sets, index actual filter plans on Postgres, and cap candidate volume with a visible request-to-narrow outcome. Cache within authorized runs only. Share no global report or conversation cache. Emit timing, queue depth, row counts, abstentions, bounded-search frequency, AI failure/cost and access-denial counts without prompt text or athlete labels.

## 7. Workspace and report design

Place **Competition planning** next to competitions/reports in the capability-filtered navigation. The opening view lets the user pick a competition and their permitted delegation, then type a question or set a target. The objective summary repeats the interpreted competition, counting unit, scope, cutoff and unresolved rules. A clarification presents actual choices from the current scope. Controls and natural language create the same typed draft.

The report starts with target, admissible ceiling, covered entries and evidence completeness as separate tiles. Clicking a number opens its definition and underlying records. Show a horizontal gap chart in original units **within** one event and category. Across different events, show a table of tiers, dates, evidence and action owners. Give each row an explanation drawer with strengths, gaps, limitations and a retest milestone. Keep withheld rows and missing inputs visible to prevent a sparse dashboard from implying poor performance.

A side panel offers follow-ups such as “which entries depend on this facility?” and “why did this candidate move?” Pin the baseline, close a slot or reserve a development slot, preview the diff, and rerun. Show before/after rows aligned by category and stable in-plan subject, affected milestones, evidence changes and constraints. If the cutoff changed, label the comparison as a refresh and distinguish the effect of new data by replaying the old assumptions on the new snapshot when authorized. Download and review use the same immutable report DTO as the screen. A revised report requires a new decision. Route coaches to authorized tasks with direct links to the existing assessment and goal views.

Reuse `KpiTile`, `Chart`, `DataTable`, `FilterBar`, `Card`, `Tabs`, shared loading/error/empty states and overlays. Charts have table alternatives, legible units, keyboard navigation and a redundant text indication for color. Hindi and English use existing i18n/IST formatting, Indian grouping and PDF fonts. Small viewports stack comparisons with consistent row labels. Pending, limited evidence, provider fallback, unavailable facility and stale/withdrawn report each have a distinct state. PDF includes objective, as-of, scenario assumptions, opportunities, evidence, reviewer, milestones, methods/limitations, version, scope and watermark. Use only currently authorized data. Refreshing permissions applies to all drilldowns and polling responses.

## 8. Implementation phases and owned files

Use proposed phases **P22–P28** after approval. The first six deliver and validate the operational release. P28 is an optional research track with a separate release gate. At implementation kickoff, check the next free phase number and rebase IDs if needed. Add task rows using the existing `Pxx-Tyy` format to the master plan/progress log and create `implementation/PHASE_XX.md` with owned paths, dependencies, checks and delivery notes. Use the numbered tasks below as task IDs in order. Mark in progress before work, update counts after each task, print the repository progress line and use scoped Conventional Commits and phase-close commits. Update the progress reporter's repository-total test with the real expanded counts. Preserve historical phase results. Generate migrations serially after rebasing. Shared registration and translation files are append-only integration points. [Master plan](IMPLEMENTATION_PLAN.md) · [progress parser](scripts/progress-lib.mjs) · [reporter tests](scripts/progress.test.mjs)

Paths below are relative to the repository root. `API` = `apps/api/src`, `WEB` = `apps/web/src`, `CORE` = `packages/core/src`, `DB` = `packages/db`, `CLIENT` = `packages/api-client/src`. Suggested filenames identify ownership. Each phase uses the common close-out gates in §9.

### P22 · Planner foundation and safe access

**Objective and dependency.** Establish an isolated, disabled-by-default module and plan/revision ownership. Depends on completed P04/P19/P21 and a fresh baseline.

1. Register tracking and inventory all existing grants and model configuration. Approve delegation, consent and pilot scope with product owner; code fail-closed behavior for missing configuration.
2. Define strict objective, revision, status and policy schemas; seed versioned policy, flags and minimal grants. Implement private plan list/create/detail, scope resolution and immutable branch revisions.
3. Generate the additive base migration for plans, revisions, runs, evidence, milestones and reviews. Include retention, indexes, uniqueness and restore/demo-reset coverage. Register API routes/client without changing existing paths.

**Modify:** `CORE/index.ts`, `CORE/schemas/index.ts`, `DB/src/schema/index.ts`, `DB/seeds/reference/{access,config}.json`, `DB/src/seed/reset.ts`, `API/{app,types}.ts`, `CLIENT/index.ts`, tracking docs and `scripts/progress.test.mjs`. **Create:** `CORE/schemas/strategy.ts`, `DB/src/schema/strategy.ts`, next generated migration/metadata, `API/modules/strategy/{routes,access,plans}.ts`, `CLIENT/strategy.ts`, co-located schema/DB/policy/API tests.

**Result and acceptance.** A permitted author can create and branch a private scoped plan. Flag-off hides and denies entry points. Two concurrent edits produce one successor for the expected version and one conflict. Empty grants, expired position and guessed IDs expose no data. **Regression:** migrate a populated P21 fixture and restore an older export into a newly migrated DB; compare existing counts, sequences and audit integrity. Exercise auth, governance and previously shipped video.

- [ ] Grants, schemas and migrations verified on fresh and upgraded databases.
- [ ] Capability × role × scope, repeated request, concurrent edit and old-client tests pass.
- [ ] Feature defaults off; phase evidence and actual test counts recorded.

### P23 · Evidence report and medal arithmetic

**Objective and dependency.** Produce a useful deterministic report from one verified upcoming individual-event program. Depends on P22, competition, assessment and analytics services.

1. Add domain-owned batch readers for eligible memberships, verified finals, last comparable assessments, benchmark provenance and facility facts. Collect a restricted input manifest. Implement strict unit/age/class/round/cutoff checks and data-gap codes.
2. Add versioned program inputs for rules, eligibility cutoffs, event slots and source/confirmation. Compute loose ceiling and evidence tiers, KPI denominators and candidate explanations. Treat incomplete programs explicitly.
3. Wire runs, evidence and polling. Snapshot a consistent cutoff, lease execution and persist a typed template report. Revalidate rights on reads and remove invalidated facts from presentation.

**Modify:** `API/modules/competition/calendar.ts`, `API/jobs/scheduler.ts`, `API/server.ts`, P22 contracts/routes/client and `DB/seeds/reference/config.json`. **Create:** `API/modules/{competition,registry,assessment,analytics,facilities}/strategy-reads.ts` where an existing projection is insufficient, `API/modules/strategy/{evidence,runs,worker,report}.ts`, `CORE/strategy/{eligibility,comparability,opportunities,claims}.ts` and associated tests.

**Result and acceptance.** A dated report explains each included/excluded event, the ten-medal target and what evidence would change the assessment. Verify hand-calculated bounds and signed gaps, counts after corrections, partial fields, an empty coach scope, cutoffs around birthdays, mixed timing methods and ties. Assert zero cross-scope reads for an empty subject list. **Regression:** compare pre/post competition, analytics and talent API responses on the same seed; test scheduler tick failure isolation.

- [ ] Every numerical claim resolves to authorized evidence or a labelled rule/input.
- [ ] Absent data never becomes zero, off-podium or a spurious probability.
- [ ] Lost worker/duplicate request resumes safely; evidence and report agree after restart.

### P24 · Constrained allocation, scenario comparison and milestones

**Objective and dependency.** Convert P23 facts into actionable alternatives under user-confirmed constraints.

1. Implement a typed slot/action catalog, constraint validation, discrete search, bounds, evidence-reservation option and deterministic tie-breaking. Persist solver configuration, selected and displaced actions and relaxations.
2. Support immutable scenario branches, compare and refresh. Add versioned milestone templates with owners and due dates. Approval is required to activate tasks.
3. Add review state transitions and transactional milestone creation. Compare runs only within accessible plan scope; use stable handles and record reasons when criteria change.

**Modify:** P22/P23 strategy schemas, API/client, `DB/seeds/reference/config.json`, reference loader if a new rule catalog is needed. **Create:** `CORE/strategy/{allocate,compare,milestones}.ts`, `API/modules/strategy/{scenarios,reviews,milestones}.ts` and unit/API suites.

**Result and acceptance.** Removing a booked venue visibly displaces affected actions. Legal entry/medal constraints remain independently enforced. A coach can see a single assigned task and latest comparable progress. Compare the solver against exhaustive enumeration on small fixtures; property-test feasible schedules, quotas, tied entries, resource overlap, deterministic replay and honest timeout bounds. **Regression:** assert that approving a plan writes only strategy records and audit events; selection, enrolment, attendance and booking-like records remain under their existing services.

- [ ] Baseline, closure, reserve and infeasible outcomes verified.
- [ ] Every recommendation has evidence, a reason, a responsible role and a next check.
- [ ] Stale approvals, duplicate tasks and out-of-scope milestone changes covered.

### P25 · Meta conversation and evidence-grounded explanations

**Objective and dependency.** Add English/Hindi objectives, clarification and follow-ups atop P23/P24 deterministic functions.

1. Introduce a planner-specific adapter interface, constructor injection, server-only configuration and fake transport. Verify allowed model with synthetic data on staging. Keep the existing video adapter contract intact.
2. Implement safe local interpretation, scoped entity choices and schema-constrained Meta turn/section selection. Bind handles to current run, context and locale. Validate semantics, claim provenance and action support before rendering.
3. Add redacted telemetry, bounded retries, timeout/circuit breaker, abuse limits and deterministic fallbacks. Audit which operations were requested and which proposal the user confirmed.

**Modify:** `API/env.ts`, `.env.example`, `API/{app,types}.ts`, strategy API/client and both locale files. **Create:** `API/adapters/strategy-meta/{client,types}.ts`, `API/modules/strategy/{turns,minimise,grounding}.ts`, `CORE/strategy/intents.ts`, bilingual adversarial and semantic evaluation fixtures under the relevant test module.

**Result and acceptance.** “What if our venue is unavailable next week?” resolves against this plan, asks for a venue or date when ambiguous, previews a patch, and reproduces the manual scenario after confirmation. “Why this athlete?” cites the right event/date/source. Test invented numbers/handles, swapped attributions, wrong direction, private names, malicious text in notes, 429, truncated JSON, stalled provider and no key. **Regression:** snapshot existing Claude, voice and push-up coaching adapter tests and environment startup behavior with an empty planner config.

- [ ] Provider payload tests exclude IDs and disallowed text, including indirectly identifying cells.
- [ ] No unauthorized tool calls, writes or unsupported factual claims pass the evaluation set.
- [ ] Provider outage preserves analytical report, structured controls and clarification.

### P26 · Planning workspace, governed reports and follow-through

**Objective and dependency.** Deliver the complete officer/coach workflow on responsive web. Depends on P22–P25.

1. Register a lazy capability/flag-gated route, a competition deep link, scoped plan picker, objective/clarification form and report view. Add evidence drill-down, assumptions, data-quality panel, scenario comparison and freshness states.
2. Build review/return flow, coach milestone inbox and measured completion. Add accessible charts, table equivalents, Hindi strings and query invalidation on scope or role switch.
3. Extend export governance with a distinct strategy-PDF path/typed request, real affected-athlete count and approval thresholds. Existing CSV/XLSX contract stays valid. Render the same authorized report DTO to PDF, add watermark/reviewer/version, and recheck scope/consent at download. Reuse report typography and audit. Avoid exposing export bytes via report GET.

**Modify:** `WEB/app/routes.tsx`, `WEB/features/competitions/CompetitionPage.tsx`, `packages/i18n/locales/{en,hi}.json`, `API/modules/exports/{service,schemas}.ts`, strategy routes/client and relevant export dataset registration. **Create:** `WEB/features/strategy/{PlanningPage,ObjectiveForm,OpportunityTable,EvidenceDrawer,ScenarioCompare,ReviewPanel,MilestoneList}.tsx`, `API/modules/strategy/{document,exports}.ts`, component/PDF/API tests.

**Result and acceptance.** The officer can complete the full story on desktop and tablet, a coach can open a scoped task on a phone viewport, and an authorized reviewer can download the approved report in either language. Check PDF totals vs DTO, Hindi glyph rendering/wrapping, keyboard focus, screen-reader table labels, narrow layouts, HTTP error and loading states. **Regression:** existing routes/menu order, report formats, approvals, watermarks and export privacy tests still pass.

- [ ] Both languages, supported viewports and table alternatives checked.
- [ ] PDF requires existing approval rules plus plan review and live scope checks.
- [ ] Draft, returned, approved, stale and revoked displays exercised end to end.

### P27 · Demo, evaluation, performance and pilot release

**Objective and dependency.** Validate operational usefulness and isolation against a real seeded end-to-end flow. Depends on P26.

1. Extend demo-only generation with a future meet, confirmed program and source-backed scenario inputs. Record the seed/time anchor; assert coverage relationships rather than fixed names or UUIDs. Reset through existing demo tooling.
2. Run the demo/evaluation matrix below, plus key-off and provider-failure variants. Establish measured budgets and a canary dashboard. Test upgraded database and production concurrency, retention and erasure.
3. Turn on a scoped pilot with an explicit feature flag, record feedback on whether reviewers can trace/act on recommendations, verify stop/recovery and write a deployment runbook.

**Modify:** `DB/src/seed/demo/generate.ts`, `DB/src/seed/reset.ts`, `docs/deployment.md`, `docs/methodology.md`, `FINAL_REPORT.md` at release, demo tour only when gated. **Create:** `DB/seeds/demo/strategy.json`, `e2e/tests/13-strategy-planning.spec.ts`, planner performance, grounding, privacy and recovery suites, `docs/strategy-pilot.md`.

**Result and acceptance.** A fresh reset reproduces the live walkthrough with machine-computed results. Establish baseline p95 for existing dashboard/profile endpoints first. Proposed pilot budgets: on documented pilot hardware and scoped seed, p95 deterministic report under 5 s for 100 athletes/10 categories, cached authorized read under 500 ms, existing endpoint p95 regression under 10% under equal load; record cold/warm runs, concurrency and hardware. Exceeding a budget blocks rollout until fixed or explicitly revised with evidence. **Regression:** run all repository test layers and the existing demo stories with planner enabled and disabled.

- [ ] Portable export/restore, interrupted jobs, reset, revocation and flag rollback rehearsed.
- [ ] Fresh-seed live scenario, no-key fallback, audit and independent human review pass.
- [ ] Actual counts, timing, unverified environments and release decision recorded.

### P28 · Validated forecast research, optional

**Objective and dependency.** Add event-specific outcome probabilities only where data and prospective validation support them. Depends on P23 snapshots and a P27-style release gate. It never blocks the operational release.

1. Obtain and validate licensed/approved historical fields and outcome labels, preregister temporal splits, baseline, performance gates and supported classes. Add an isolated, versioned evaluation/model registry and aggregation policy.
2. Implement baseline and full-field simulator in pure TS; build a repeatable offline evaluation command and model card. Persist input hashes, horizon, parameters, seed and subgroup evaluation. Version algorithm and retain independent review.
3. Add feature-gated forecast section to existing DTO, workspace and PDF. Invalidate model availability when permissions, cohorts, inputs or approval change. Run in shadow mode before user display.

**Modify:** strategy forecast union, reference config, schema index, report renderer, web report/PDF and package scripts. **Create:** `CORE/strategy/forecast/{baseline,simulate,evaluate}.ts`, `DB/src/schema/strategy-models.ts`, next additive migration, `API/modules/strategy/forecast.ts`, evaluation CLI under `API/scripts`, model-card template and time-split fixtures.

**Result and acceptance.** A held-out eligible event yields an audited conditional distribution, or an unavailable reason when any gate fails. Test shared athlete shocks, medal conservation, ties, withdrawals, sparse fields, no future leakage, calibration and portfolio interval coverage. **Regression:** disabled capability is byte-compatible with the operational report's unavailable branch; removing a model does not invalidate deterministic planning or earlier approved analytical facts.

- [ ] Independent chronological validation and subgroup checks meet registered thresholds.
- [ ] Analyst/Directorate sign-off binds the model to its event class and validity period.
- [ ] Drift/expiry/failed validation disables predictive output while core planning remains usable.

## 9. Verification, recovery and demonstration

**Common phase gate.** Add tests alongside code, test-first for rules and analytics. For each phase run the affected Vitest suites, then `pnpm test`, `pnpm typecheck`, `pnpm lint` and relevant Playwright stories, with the full `pnpm test:e2e` suite at release and whenever shared navigation, auth, exports or scheduler changes. Validate fresh/upgrade PGlite and a PostgreSQL 16 CI job for migration, leasing, concurrent review and indexes. Check earlier API contracts, mobile typechecking/sync and app-open workflows. A skipped environment is an open validation item. Record actual results in progress, update the phase checklist and finish with the repository phase-close commit.

| Failure to exercise | Test oracle and expected behavior |
| --- | --- |
| Same mark corrected after cutoff, duplicate import, rank repeated in heats | Frozen run reproducible subject to continued access. Refresh uses latest verified final once. Historical evaluation excludes rows whose as-known state cannot be reconstructed. |
| No athletes, unknown event, missing field, zero denominator, expired rules | Structured clarification or named missing inputs. Partial bound clearly labelled. No fictitious athletes, ranks or chances. |
| Athlete transfers, consent withdrawn, reviewer reassigned mid-run, cross-plan evidence handle | Recheck before provider transfer, committing/serving output, drilling through and exporting. Invalidate on access loss. No unauthorized facts or residual counts in cache, logs or PDFs generated afterwards. |
| Low sample of late developers, classification mismatch, data-poor district | No cross-category rank, no penalty for missing data. Show collection opportunities. Suppress tiny cohorts and inferable complements. Audit exposure and missingness by cohort where authorized. |
| Greedy plan inferior, tight caps, overlapping entries, negative budget, daylight/calendar boundaries | Compare small instances against an exhaustive oracle. Constraint violations are zero. Use IST dates and explicit venue time zones on input. Invalid intervals fail schema checks. |
| Confident provider prose, same valid number attached to wrong person/event, adversarial Hindi/English follow-up | Golden fixtures carry expected intent, slots, clarification, claim references, prohibited disclosures and allowable actions. Assert exact semantics and row ownership. Reject unauthorized output; use local composition. |
| Retries, refresh token expires, competing revisions/reviews, worker killed after computing | One durable run per request, one activation per approved action. Lost lease cannot publish. Pending work resumes or fails with a stable reason. Sign-in again before reading. |

**AI evaluation.** Keep a versioned set of synthetic multi-turn dialogues in English, Hindi and mixed language with reviewer-labelled expected results. Include ambiguous venues, a wrong yet in-scope athlete handle, an unsupported causal claim, a fake instruction embedded in a note, an unanswerable forecast and provider failures. Separate development and held-out paraphrases by scenario family. Compare form, local parser and provider paths against the same deterministic oracle. Release gates: zero accepted unsupported factual claims, zero data disclosures, all deliberately ambiguous critical writes require clarification/confirmation, and 100% coverage of missing-data and key-off cases in the suite. Proposed usability gate: at least 90% correct supported intent/slot interpretation per language on a held-out balanced set, counting abstentions separately and publishing denominators. A bilingual coach and an officer independently assess whether an action is justified, practical and correctly attributed. Report disagreements and revise fixtures/policy. Log model/config version before changing prompts. Run mock transport in CI and a separately authorized synthetic live smoke in staging.

**Five-minute demonstration using the actual pipeline**

1. Reset synthetic data, run migrations/reference/demo seeds and existing analytics. Prepare a future dated meet and organizer-confirmed category/entry rules via demo-only inputs. Seed one comparable verified result, one superseding correction, a candidate with sparse history, a constrained coach/venue slot and an out-of-scope athlete. Use generated IDs and relative dates. Historical demo data contains two prior meet dates per district/sport; check actual categories against the demo program. Do not seed finished recommendations, probability numbers, final reports or recorded AI replies.
2. Sign in as a division officer. Ask for ten medals at the upcoming meet. Resolve date, edition, delegation and event categories in the workspace. Open the arithmetic behind the target and one verified performance behind an event opportunity. Show the reason a sparse entry needs a retest. No forecast is a legitimate result.
3. Pin the baseline. Ask “What changes if this venue is unavailable next week?” Select the scoped venue, confirm the closure and recompute. Show one displaced action, the replacement if feasible, the exact capacity difference and any unchanged legal ceiling. Reserve a development slot and compare who gains a measurement opportunity.
4. Submit the preferred revision. A different authorized reviewer approves it. Switch to a coach's scoped inbox, open the assigned retest and the source measurement. Enter a verified follow-up through the normal assessment workflow. Refresh as the officer and trace the KPI change to the new evidence.
5. Open the watermarked executive brief in Hindi. Repeat an explanation with the provider disabled to demonstrate the deterministic path. Demo fixture assertions should establish a measurable changed allocation; displayed values come from the run. Save timing and accessibility results with the phase report.

**Operational risks and recovery**

| Risk | Mitigation and rollback |
| --- | --- |
| Program rules or opponent data are unreliable | Track source, author, confirmation and effective date. Hide the affected ceiling/forecast and keep evidence collection actionable. |
| Users treat priority as formal selection or committed training | Label draft vs approved milestones, name responsible humans and link separately to existing selection and training workflows. Track coverage/verification outcomes before promising medal uplift. |
| Slow search, large scoped reads or API process starvation | Bound inputs and work per tick, chunk or yield CPU work, measure event-loop lag, stop new runs and offer narrowing. Move bounded compute to a Node worker thread if pilot budgets require it. Keep the single API deployment. |
| Provider unavailable, invalid response or budget exhausted | Open circuit only for planner calls; use deterministic report. Disable planner Meta independently of video coaching. Re-enable with a synthetic smoke. |
| Incorrect grant, snapshot or calculation | Disable global planner flag and worker processing; prevent queued or cached reads/exports while disabled. Per-institution rollout intersects global entitlement and explicit pilot scope. Wider-scope reports include enabled constituents only and clearly label partial coverage. Revoke links, invalidate affected runs, fix forward, rerun with new version and require reapproval. Previously downloaded files cannot be recalled; keep an export audit. |
| Migration or deployment interrupted | Back up first, apply additive migration before registering routes, then seed defaults. Roll back to the older application with strategy disabled, preserve tables and audit history, and repair via a new forward migration. Test full export/restore including a pre-feature archive. |
| Retained reports expose data after withdrawal | Store minimal facts and source-to-run reverse indexes. Recheck live permissions and consent immediately, quarantine affected runs and purge sensitive payloads according to approved retention. Include planner data in governance requests, restore verification and retention tests. |

**Release decision.** P22–P27 can deliver a functioning competition planning workspace on the current stack. Enable it for the pilot when officers can trace each major decision to a verified fact or explicit assumption, coaches can act on scoped milestones, and regressions and scope-isolation tests pass. P28 has its own go/no-go decision based on performance against real future competitions. The planning release remains valuable when every forecast is withheld.
