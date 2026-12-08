# Abhyudaya — Web UI implementation plan

**Date:** 08-12-2026 · **Status:** Proposed implementation backlog; analysis completed.
**Scope:** `apps/web`, including desktop, tablet, phone browsers and the PWA. Native mobile UI is excluded.
**Baseline:** Working tree inspected during active P22 and video development; latest observed commit
`8d0bb37`. Recheck these two areas before starting implementation because concurrent work is changing them.
P22 route/client integration and stress-test components appeared during the review; the P22 entries below
are integration/acceptance gates, not instructions to overwrite or duplicate that concurrent implementation.
**Product authority:** [PRD](PRD.md) §13 and §19.5, [master plan](../IMPLEMENTATION_PLAN.md),
[progress](../IMPLEMENTATION_PROGRESS.md), and [P22](../implementation/PHASE_22.md).

## 1. Recommendation and review boundaries

Evolve the existing application into a more coherent, task-oriented web experience. The main work is
role-specific entry points, navigation, reusable interaction patterns, and completing the end-to-end
experience of existing screens. Retain React, Vite, Tailwind, Radix, TanStack Query/Table, ECharts,
the shared typed client, and the existing Abhyudaya UI visual language.

The codebase already contains a substantial working UI. At the inventory checkpoint there were
**64 feature routes, 43 navigation registrations, 19 feature directories and 29 web test files**.
Navigation registrations are capability-filtered; an individual user does not see all 43 entries.
The web source inventory contained 236 TS/TSX/CSS/JSON files, including tests. New P22 files were being
added during the review, so these counts describe a checkpoint rather than a permanent inventory.

Review covered the repository architecture, PRD and implementation records; the complete web route and
feature inventory; shared components, styling, authentication, queue and client wiring; representative
screen implementations in every web feature area; and existing component/E2E coverage. API registration,
module boundaries, shared contracts and persistence were inspected as web dependencies. This is a
code-based UI assessment, not a line-by-line security audit of every backend file or a new visual browser
audit. Visual defects, device behavior and accessibility conformance require the checks in stage W0.

Preserve these existing strengths:

- Capability-aware lazy routes, reusable fields/dialogs/tables, light/dark/outdoor tokens and EN/HI resources.
- Working registry, coach capture, assessment, analytics, case, selection, reporting and portal flows.
- Shared calculations and validation in `packages/core`; business settings supplied by the backend.
- Chart table alternatives, visible uncertainty, consent controls, masked comparisons and audit infrastructure.
- Existing Playwright stories, responsive checks, accessibility checks and first-load bundle budget.

Do not create another backend, rebuild analytics in React, introduce a second design system, replace real
data with dashboard fixtures, or convert the operational console into a marketing-style interface.
No application behavior is changed by this planning task.

## 2. Code-grounded findings

Priority here describes implementation order. An observed implementation gap is distinguished from a
design recommendation; visual severity has not been measured in a fresh browser session.

| ID | Evidence in current source | User impact and planned response | Priority |
| --- | --- | --- | --- |
| F01 | [HomePage](../apps/web/src/app/pages/HomePage.tsx) shows a greeting, optional compact dashboard, all permitted shortcuts and a capability/rule list. It does not dispatch coaches to Today or families to their portal. | Make home answer the user's daily question. Reuse Today, Portal and Dashboard views; move permission details to account/help context. | P1 |
| F02 | [routes](../apps/web/src/app/routes.tsx) and [Sidebar](../apps/web/src/app/shell/Sidebar.tsx) distinguish only work/admin groups. [BottomNav](../apps/web/src/app/shell/BottomNav.tsx) takes the first four permitted primary routes. | Group work by purpose and explicitly configure primary web destinations per acting role. Preserve existing URLs and capability checks. | P1 |
| F03 | The position/scope trigger in [TopBar](../apps/web/src/app/shell/TopBar.tsx) is `hidden ... lg:flex`; the profile menu displays the position but has no equivalent switcher. | Expose acting position and scope switching on tablet/phone browsers. Distinguish changing authority from filtering within that authority. | P0 |
| F04 | [DataTable](../apps/web/src/components/data/DataTable.tsx) sorts/filters its supplied rows locally. [AthletesPage](../apps/web/src/features/registry/AthletesPage.tsx) supplies cursor-loaded batches of 50. | Sorting loaded rows can look like a global ordering. Introduce explicit client/server modes; label partial sets and use server sorting only when the endpoint supports it. | P1 |
| F05 | [InboxPage](../apps/web/src/features/alerts/InboxPage.tsx), [DataQualityPage](../apps/web/src/features/data-quality/DataQualityPage.tsx) and [AuditPage](../apps/web/src/features/admin/AuditPage.tsx) keep filters in local state. Several tab containers are uncontrolled. | Extend existing URL filter patterns so a copied link or browser Back restores the intended work queue and tab. | P1 |
| F06 | [RegisterAthletePage](../apps/web/src/features/registry/RegisterAthletePage.tsx) and [SessionForm](../apps/web/src/features/training/SessionForm.tsx) retain drafts in component state. [session](../apps/web/src/lib/session.tsx) preserves mounted input on token expiry, but idle sign-out clears the query client and unmounts protected work. | Add a defined draft/recovery policy, navigation protection and consistent field errors. Do not promise recovery of data that was never persisted. | P0 |
| F07 | [OfflineQueue](../apps/web/src/lib/offline-queue.ts) has a single default database and no user/position ownership in queued records. [online](../apps/web/src/lib/online.ts) flushes using the current client. The banner displays failed counts but has no record review UI. | Scope queues to identity and authority before extending them; add a queue workbench with safe retry, correction and discard. Verify account-switch behavior with a regression test. | P0 |
| F08 | [StationPage](../apps/web/src/features/assessments/StationPage.tsx) posts results directly; training sessions explicitly queue network failures. The service worker caches the app shell, not API data. | Define offline support per operation. Test-day offline capture requires authorized local prerequisites and idempotent replay; shell caching alone does not deliver it. | P0 dependency / P1 delivery |
| F09 | [Chart](../apps/web/src/components/charts/Chart.tsx) makes definition/freshness optional, hides rendered marks from assistive technology and always offers browser-generated CSV. [DashboardView](../apps/web/src/features/dashboards/DashboardView.tsx) separately uses authorized, audited exports. | Complete chart context and keyboard access, and connect sensitive exports to the export policy/audit path. Keep the accessible table view. | P0 export policy / P1 accessibility |
| F10 | [AthleteProfilePage](../apps/web/src/features/registry/AthleteProfilePage.tsx) defines up to 13 tabs. Dashboard and Performance both expose metric information. | Organize the profile around summary, evidence and management; preserve tab deep links and move low-frequency tasks behind clear secondary navigation. | P1 |
| F11 | [SelectionPage](../apps/web/src/features/talent/SelectionPage.tsx) contains candidate, comparison, panel and finalization concerns in one large file. Finalize directly triggers its mutation. P22 review contracts exist, but the review workflow was still under construction. | Split the workspace, add an explicit finalization review step, and integrate P22 only after its contracts and authorization are ready. Do not label unfinished AI screens as delivered. | P1 / P22 dependency |
| F12 | [responsive tests](../e2e/tests/10-responsive.spec.ts) exercise 15 top-level paths at four widths. [accessibility tests](../e2e/tests/11-accessibility.spec.ts) use similar paths and fail serious/critical axe findings. The configured browser project is Chromium. | Add detail screens, forms, drawers, Hindi, themes, keyboard and additional browser coverage. Existing overflow checks do not prove task usability or full WCAG conformance. | P0 baseline / P1 expansion |
| F13 | General layout/form/locale helpers live in [registry/shared](../apps/web/src/features/registry/shared.tsx) and [registry/form](../apps/web/src/features/registry/form.tsx), imported by unrelated features. Several page files exceed the repository's 300-line aim. | Extract neutral UI helpers incrementally and split files while changing their workflows. Keep domain-specific registry helpers in the feature. | P1 |

`IMPLEMENTATION_PROGRESS.md` reports earlier full-suite results, including P21's 814 passing tests and
subsequent video/P22 work. Those historical numbers are not evidence that this changing working tree has
passed a new full regression. See §10 for checks performed for this plan.

## 3. Proposed information architecture

### Role entry points

Keep `/` as the stable signed-in entry URL and render an authorized role home. Extract reusable content
from existing route pages rather than nesting page headings or duplicating their fetching logic.
Capability filtering remains mandatory within every role preset. A role label never grants access.

| Acting user | Main question | Home composition | Primary actions |
| --- | --- | --- | --- |
| Coach | Who needs me today? | Current scope/sync, today's sessions, due tasks, cases, assessment reminders | Take attendance, log session, enter test result |
| Institution head | Which squads need attention? | Squad status, attendance, test coverage, approvals, cases, facility concerns | Review late entry/corrections, schedule tests, open squad |
| District/division officer | Where should I intervene? | Comparable institution summaries, trends, overdue cases, DQ issues, talent pipeline | Drill down, assign follow-up, open evidence |
| Directorate | Where is support needed across the state? | State/division summaries, uncertainty, trends, deadlines, reports/approvals | Drill down, review selection, approve export |
| Athlete/guardian | How am I/my child progressing? | Child selector where applicable, plain-language status, goals, next event, approved advice | View progress, contact coach, manage permitted consent/requests |
| Test administrator/panel member | What work am I authorized to complete? | Assigned test events or selection events and deadlines, with expiry/scope visible | Open station or panel workspace |
| MIS/administrator | What needs maintenance or review? | Data-quality queue, access changes, configuration tasks and audit status | Open a specific operational queue |

### Navigation groups

Use a separate navigation presentation mapping keyed by the existing route path, preserving the
append-only route registration convention. Only authorized, nonempty groups render.

| Group | Existing destinations |
| --- | --- |
| Overview | Home, dashboard, notifications |
| Daily work | Today, training, alerts, injuries, wellness |
| Athletes and people | Athletes, coaches, institutions, squads via their parents, imports/corrections |
| Testing and competition | Test days, due tests, test library, verification, competitions |
| Talent and development | Watchlist, nominations, selections, trials, coach development/requests |
| Progress and insights | Achievements, reports, narratives, facilities, What works |
| Administration | Data quality, privacy, grievances, users, master data, settings, flags, audit, export, analytics runs |

Data quality may also be a prominent officer-home shortcut. A group is a presentation choice, not a
change to authorization. Offer current-location breadcrumbs and clear parent links on detail screens.
For phone browsers use explicit role presets: coach **Today / Alerts / Athletes / Tests / More**;
families **Progress / Notifications / More** where permitted; officials **Home / Alerts / Reports / More**.
Do not expose disabled fake destinations merely to fill the bottom bar.

## 4. Visual and interaction specification

Retain the PRD's calm navy/slate interface, Noto Sans/Devanagari, restrained amber accents, flat bordered
surfaces, 4 px spacing rhythm and semantic status colours. Build on `styles/tokens.css` and `styles/app.css`.
Keep status meaning stable across themes. Replace stray raw decorative colours with semantic tokens when
touching the component; avoid a repository-wide cosmetic rewrite.

| Surface | Desktop | Tablet | Phone browser |
| --- | --- | --- | --- |
| Shell | Grouped rail, persistent scope and search; 1,280 px dashboard content cap | Collapsible rail; scope available without desktop-only controls | Role bottom bar, accessible More drawer, compact header with scope action |
| Page header | Title/question, context and one dominant action | Actions wrap into a deliberate second row | Main action below heading or in a bottom action bar, never covered by navigation |
| List/work queue | Compact table, filters, total count, relevant row actions | Comfortable density and explicit priority columns | Cards for ordinary work queues; contained, labelled scrolling for genuinely comparative tables |
| Detail workspace | Evidence beside action/history | Stacked or adjustable two-column layout | One section at a time; return to list retains filters and scroll context |
| Capture form | Roster/station beside entry and validation | Large numeric entry and touch targets | 48 px key capture actions, keyboard-aware footer, clear saved/queued status |
| Charts | Finding, comparison, uncertainty, definition, freshness | Fewer simultaneous panels | Readable summary followed by chart/table; no clipped axes or essential hover-only information |

Acceptance includes 375, 768, 1280 and 1440 px widths, 200% zoom/reflow checks and real Hindi strings.
Use readable 14 px or larger operational text on phone capture screens; reserve smaller supporting type
for appropriate desktop context. Test reduced motion, forced colours, dark mode and outdoor mode.
These are target behaviors, not claims about the current rendered application.

Every editable workflow must distinguish: editing, saving, saved to server, queued locally, rejected,
conflict, stale data and read-only access. Do not show a successful server-save message for a queued write.
Show inline validation and focus the first invalid field; preserve entered values after recoverable errors.
Empty states explain why and offer an authorized next action. Permission states distinguish missing
capability, out-of-scope entity, expired panel access and consent restrictions without exposing hidden data.

Use undo only where a real domain operation supports reversal. Append-only results require a correction
record; finalized selection and consent withdrawal require explicit consequence review. Do not implement
the PRD's general undo wording by deleting measurements or reversing irreversible actions in the browser.

## 5. Web feature coverage and planned changes

All rows below describe existing areas to improve; only the P22 addition is a substantial new workspace.
Paths are relative to `apps/web/src/features/` unless a route is shown. “Existing API” means callable
client methods were found, not that every proposed interaction already has an endpoint.

| Area / source | Existing web coverage | Next implementation slice | Dependencies / acceptance |
| --- | --- | --- | --- |
| Shell/auth — `app/`, `lib/session.tsx` | OTP/password forms, guards, reauth, search, themes, personas and update/offline banners | Role homes, grouped nav, scope on all widths, session-safe drafts and update prompts | Existing auth/search/dashboard/training/portal APIs; no stale previous-position data after switching |
| Registry — `registry/` | Athlete search, registration, consent/OTP, guardian/enrolment sections, ID cards, coaches, institutions, squads, imports and correction decisions | Resumable registration, explicit duplicate/consent steps, predictable list/detail navigation, import dry-run/error review | Existing registry methods; verify draft privacy, conflict behavior, append-only/history semantics and Hindi |
| Athlete workspace — `athlete-profile/` + registry profile | Dashboard, goals/roadmap, history, identity and links to related features | Status/reason first, four metric cards, next action, clear goal progress; group secondary tabs and avoid repeated overview content | Existing insights/goals/history APIs; preserve `?tab=` links and role-specific tab availability |
| Analytics — `analytics/` | Performance tab, metric explanation dialog, analytics-run admin | Consistent source/freshness/provisional states; drill from metric to its supporting test records | Existing analytics response/lineage; never recompute server scores in page components |
| Training — `training/` | Today, sessions, roster, RPE, pass-around, voice, injuries and wellness | Optimize attendance-to-save flow, show missed tasks, saved/queued distinction, recovery and late-entry reasons | Existing training API; queue isolation first; consent-aware roster and medical field restrictions preserved |
| Assessments — `assessments/` | Test library, events, station, keypad/stopwatch, result review, due and held results | Focused station mode, visible progress, protocol/conditions, rapid next-athlete flow, resilient draft and explicit offline support | Existing assessment API; offline bootstrap/replay and camera scan support require contract/browser checks; typed/hardware-scanned ID remains a fallback |
| Video — `video/` | Upload/capture form, analysis/review, frame scrubber, comparison, coaching/challenges and voice cues | Clear capture → analyse → coach confirm → next set → compare sequence; keep uncertainty, retake and permission/error states visible | Preserve active video work and its new ChallengeResult; load MediaPipe only when needed; test consent denied, unsupported media and interrupted processing |
| Competitions — `competitions/` | Competition lists/detail, manual/bulk results, bouts, sheet extraction and verification | Review workspace with row-level exceptions, matching confidence, source context where available and a safe final save | Existing competitions/extraction API; source preview may need an authorized file contract; never auto-accept extracted records |
| Alerts — `alerts/` | Inbox/case panel, transitions, interventions, snooze, notifications/preferences, rules and What works | URL-preserved queues, clearer deadlines and ownership, focused case timeline and visible mutation failures | Existing case/notification APIs; retain required reasons, server deadlines and per-case access |
| Talent — `talent/` | Watchlist, evidence, nominations, panels, masked comparison, trials and finalization | Split selection workspace, clarify provisional decisions, compare/readiness states and finalization confirmation; integrate P22 | Existing talent APIs for current workflows; P22 prerequisites in §8; keep human decisions separate from analysis |
| Coaching — `coaching/` | Funnel, own/official development views, notes, reviews, plans, requests and surveys | Explain context and intervals before the index; actions and review date prominent; consistent own/shared views | Existing coaching API; keep private notes and anonymous survey safeguards; no public coach league-table redesign |
| Achievements — `gamification/` | Badge cabinet, records, levels, streaks, insights and configured leaderboards | Personal progress first, understandable criteria, relevant comparison groups and clear insufficient-data states | Existing gamification definitions; no UI hardcoding of thresholds or ranking policy |
| Dashboards — `dashboards/` | Role hierarchy, KPIs, child drill-down, trends, deadlines, make-up, saved views and district tile map | Action-oriented hierarchy, reliable URL context, comparable denominators and clearly labelled tile map | Existing summary/saved-view APIs; retain map fallback until approved geometry exists; reuse authorized exports |
| Facilities — `facilities/` | Facility overview, condition mix/trends and inspections | Prioritized inspection queue, actionable institution detail and readable small-screen rows | Existing facility API; retain configured conditions and inspection history |
| Data quality — `data-quality/` | Issue queue, verification links and institutional scores | Persistent filters, evidence/action split, reasons and completion feedback | Existing DQ/verification APIs; surface stale/concurrent state rather than silently dropping actions |
| Reports — `reports/` | Generate, download, schedules, exports and approvals | Shareable tabs, filter/scope summary, real job status, preview/download and approval state | Existing report/export APIs; use returned lifecycle states, add contract work only where needed |
| Narratives — `narratives/` | Athlete/report drafts, edit/approve/reject and provenance | Compact source-linked review, clear AI/template labels and version history | Existing narrative API; generated text stays distinct from coach-approved text |
| Family portal — `portal/` | Child selection, progress, tests/goals/events, approved advice, consent, grievance and correction requests | Short progress-first page with secondary privacy/request sections; persistent child context without identity leakage | Existing portal/governance methods; verify cross-child state reset and authorized consent actions |
| Governance — `governance/` | Grievance handling, data-principal requests and consent registry | Deadline-focused queues, clear case detail and reasoned closure; add direct page tests | Existing governance methods; no dedicated test file was found in this directory at the checkpoint |
| Administration — `admin/` + settings page | Users/positions, schema-driven master tables, weights, flags, audit, full export/demo reset | Group settings by purpose, validate before submit, show old/new values and effective date, consistent errors/confirmations | Existing admin/config APIs; changes remain versioned/audited; do not turn the CLI restore operation into an unrequested browser feature |

## 6. Reusable implementation contracts

Create or extend these pieces as a screen needs them. Existing components remain the starting point.

| Component / helper | Location proposal | Required behavior |
| --- | --- | --- |
| `PageHeader`, `PageActions`, `SectionHeader` | `components/layout/` | One page H1, consistent context/breadcrumbs and action placement; migrate generic registry header by re-export before switching imports |
| `RoleHome` and navigation presentation | `app/pages/`, `app/shell/` | Explicit role preset + capability filter; stable URLs; query reset on identity/position change |
| `ResponsiveCollection` + extended `DataTable` | `components/data/` | Explicit total/loaded counts, client/server sort distinction, empty/error/loading states and accessible row links; optional phone card renderer |
| URL-state helpers | `lib/` | Typed filter/tab/sort parsing, safe defaults, reset dependent cursors, preserve unrelated parameters; do not put PII or case notes in URLs |
| `FormErrorSummary`, dirty-state guard | `components/ui/`, `lib/` | Field wiring, pending lockout, inline server errors, first-error focus, cancel/retry with values retained |
| Draft policy/store | `lib/` | Identity/scope/entity/version keys, explicitly allowed fields, expiry/clear rules, restore prompt; OTPs and selection evidence never persisted |
| `SyncDetails` and record status | `features/sync/` (new web feature) | Owner-filtered pending/failed records, reasons, safe retry/correction/discard and counts aligned with the banner |
| `EvidencePanel`, `ReviewTimeline` | `components/data/` where genuinely shared | Source date/type/version, accessible explanation and action history; domain-specific authorization/labels remain in feature code |
| `ConfirmActionDialog` | `components/ui/` | Specific consequences, affected records/count, reason where required, cancel and duplicate-submit protection |
| Chart contract extension | `components/charts/` | Required context for production analytics, table/keyboard alternatives, export callback with permission/audit handling; neutral reusable charts must not own business export rules |

Use TanStack Query for remote state, URL state for navigation/filter context and local state for ephemeral
interaction. Namespace sensitive transient state by identity/acting position and cancel old requests during
switches. Avoid adding a general global state framework to solve isolated form or routing problems.

Keep package boundaries: shared domain types/validation in `packages/core`; HTTP contracts in
`packages/api-client`; both language resources in `packages/i18n`; server policy remains authoritative.
New UI presentation defaults may be code, but thresholds, eligibility, metric weights and ranking rules
must come from approved configuration. New schema work, if required for drafts or jobs, needs a new
migration and belongs to the owning module.

## 7. Delivery stages and task checklist

Stages are a web backlog layered over completed product phases. They do not reopen P01–P21 or create
fake completion totals. P22 work remains owned and tracked by its existing phase. Deliver small logical
commits with tests, then update progress with actual checks. Do not edit shared files concurrently.

### W0 — Establish the rendered baseline and dependencies (P0)

**Depends on:** none. **Paths:** planning docs, `e2e/`, test fixtures and local run configuration as needed.

- [ ] W0.1 Recheck the working tree/P22/video checkpoint; map all current routes to role, API, primary action and online/offline policy.
- [ ] W0.2 Capture representative current screens at four widths in EN/HI, including detail views and open dialogs. Record task problems separately from aesthetic preferences.
- [ ] W0.3 Resolve the Node/pnpm execution mismatch, run current web tests/typecheck and record the precise baseline; retain independent full-suite evidence.
- [ ] W0.4 Confirm API support for global sorting, draft recovery, audited chart exports and offline test-day prerequisites; split missing contracts into owning-module tasks.

**Exit:** traceable issue list, screen/state matrix and reproducible validation commands. No screenshot-only
redesign that drops a working action, permission rule or product requirement.

### W1 — Shared patterns and session/offline correctness (P0/P1)

**Depends on:** W0. **Paths:** `components/`, `lib/`, `app/auth/`, web sync feature; targeted API/client changes.

- [ ] W1.1 Extract neutral layout/form helpers; add consistent error/empty/pending and confirmation patterns to the existing design-system gallery.
- [x] W1.2 Define account/position cache boundaries and draft lifetimes; implement protected navigation and recovery for registration/session forms first.
- [x] W1.3 Isolate queued writes by owner/scope, handle auth expiry without replay under another user, and expose failed-record recovery.
- [ ] W1.4 Extend DataTable/filters and chart context/export contracts; migrate one representative list and one chart before expanding usage.

**Exit:** account A's queued records never replay as B; scope changes cannot expose old sensitive data;
partial dataset sorting is explicit; failed writes remain actionable; protected exports follow server policy.

### W2 — Navigation and useful role homes (P1)

**Depends on:** W1 patterns. **Paths:** `app/pages/HomePage.tsx`, `app/shell/`, navigation presentation mapping.

- [x] W2.1 Add role-specific home compositions using existing Today/Portal/Dashboard content and real pending work.
- [x] W2.2 Add grouped rail/More navigation and explicit phone-browser primary destinations; preserve route registrations and deep links.
- [x] W2.3 Make scope/position controls accessible at every width; make loading/refresh behavior after a switch explicit.

**Exit:** every role reaches its primary task from home; unauthorized destinations stay absent; tablet/phone
users can switch their authorized acting position; all old route URLs still resolve appropriately.

### W3 — Athlete, registry and coach capture workflows (P1)

**Depends on:** W1–W2. **Paths:** `registry/`, `athlete-profile/`, `analytics/`, `training/`, `assessments/`.

- [ ] W3.1 Improve search/list/detail return state, registration, duplicates, consent and bulk-import error review.
- [ ] W3.2 Consolidate athlete overview and secondary navigation; preserve all 13 tab destinations through compatible mapping.
- [ ] W3.3 Optimize Today → attendance/session → save, including late entry, voice draft review, pass-around and queue feedback.
- [ ] W3.4 Improve station focus/protocol/next-athlete controls; implement offline result capture only after W0/W1 prerequisites, with correction and exceptional-result handling.

**Exit:** coach and institution-head browser journeys complete in both languages on phone/tablet; blocked
consent is explained; a network drop neither loses an accepted local draft nor duplicates submitted data;
scores and norms stay consistent with shared/backend calculations.

### W4 — Officer insight and action workspaces (P1)

**Depends on:** W1–W3 patterns. **Paths:** `dashboards/`, `alerts/`, `data-quality/`, `facilities/`, `coaching/`, `reports/`.

- [ ] W4.1 Prioritize dashboard exceptions/actions while retaining denominators, context, uncertainty, saved views and hierarchy.
- [ ] W4.2 Standardize inbox/DQ/verification list-detail behavior with URL context and focused evidence/actions.
- [ ] W4.3 Improve coaching development/facility follow-ups and contextual comparison; preserve self/private views.
- [ ] W4.4 Improve report generation, status, approval and export flows; preserve period/scope and expose failures.

**Exit:** district → institution → athlete → case/verification → report journeys preserve context and
authorization; pending exports cannot be downloaded through a generic chart button.

### W5 — Video, competition review, family and governance (P1/P2)

**Depends on:** W1–W4 patterns; latest video changes reconciled. **Paths:** corresponding feature directories.

- [ ] W5.1 Refine video capture/review/challenge/compare states without replacing the active implementation; add browser interaction coverage.
- [ ] W5.2 Improve competition result and extraction exception review, evidence access and final confirmation.
- [ ] W5.3 Simplify family progress/child selection and secondary privacy/requests; retain approved narratives and achievements.
- [ ] W5.4 Improve governance/admin task queues, configuration previews and mutation errors; add dedicated governance screen tests.

**Exit:** users can explain what is measured, proposed and confirmed; AI output never silently commits a
result; child changes reset child-specific form state; privacy and administrative actions have clear outcomes.

### W6 — P22 selection stress-test integration (P2, dependency-gated)

**Depends on:** W1/W2 and P22's evidence, rubric, run/client and response contracts. **Paths:**
`features/talent/SelectionPage.tsx`, `features/talent/stress-test/`, shared client/i18n registration.

- [ ] W6.1 Split current selection page into manageable pool/comparison/panel/action components; add finalization review.
- [ ] W6.2 Complete rubric/source approval, challenge list/run history, evidence drawer and constrained scenario views against typed responses.
- [ ] W6.3 Complete reasoned responses, stale/expired/restricted states and masked export integration; validate EN/HI and keyboard behavior.

**Exit:** the P22 gates in §8 pass. W2–W5 can ship independently; unfinished P22 must not delay improvements
to existing workflows or appear as an enabled production feature with fabricated results.

### W7 — Release verification (P0 release gate)

**Depends on:** each shipped slice; full gate after all included stages. **Paths:** component tests, `e2e/`, docs.

- [ ] W7.1 Expand browser journeys to the complete changed route/state matrix, including Hindi, dialogs and detail screens.
- [ ] W7.2 Verify keyboard, screen reader, zoom/reflow, contrast, reduced motion and touch operation; add focused visual regression baselines.
- [ ] W7.3 Run regression, typecheck, lint, first-load budget and representative heavy-route performance; verify production-build PWA behavior.
- [ ] W7.4 Record real pass/fail counts, remaining limitations and pilot feedback; update relevant phase checklists only for completed implementation.

**Exit:** no untriaged task-blocking errors, permission leaks, lost drafts or misleading save/export states.
All required checks pass for the release candidate. Prior tests remain intact and failures are not marked done.

**Recommended first delivery:** W0 + W1 correctness foundations + W2, followed by a complete coach
Today → session → athlete journey from W3. This demonstrates the shared patterns before migrating every page.
For sizing, W0/W2 are medium slices, W1/W3/W4/W5 are large multi-PR slices, and W6 is contingent on P22.
Calendar estimates should follow the rendered baseline and contract checks; no staffing assumptions are
required to start the first slice.

## 8. P22 and backend dependency gates

The selection stress test must extend the existing event route, for example
`/talent/selections/:id?tab=stress-test`. Avoid creating a second selection lifecycle. Existing
P22 source files and translations are work in progress; reconcile them before adding components.

Required sequence: approved rubric → provisional decisions/readiness → durable run → masked findings →
source evidence → permitted scenario → reasoned response → reviewed run → separate human finalization.

| Dependency | Web behavior | Gate |
| --- | --- | --- |
| Event authorization, expiry/conflict and revision | Access-specific read-only/error state; clear stale query content | Server denies out-of-scope and expired/conflicting access, including evidence/export reads |
| Approved rubric + source projections | Show current rubric version, missing evidence, units, dates and provenance | Never invent citations, normalize arbitrary values in React, or auto-approve extracted criteria |
| Durable run/client API | Queued/running/completed/failed/cancelled states; refresh/reopen resumes status | No duplicate execution on repeated click; no fake progress percentages |
| Deterministic scenarios and AI explanation | Baseline vs hypothetical result; explicit deterministic-only fallback | Changing a scenario never edits the official rubric or selection decision |
| Review responses/finalization | Required reasons, history, stale warning and explicit finalization confirmation | Current revision checked server-side; stress test stays advisory unless approved configuration requires review |
| Export/retention | Masked, user-initiated export; unavailable-source/history labels | Reauthorize and audit; do not cache panel evidence in PWA storage, local drafts or offline queues |

Other backend work stays narrowly tied to web behavior: server sort/pagination contracts, an authorized
export path for protected charts, authorized offline prerequisites, or a recovery draft service if required.
Keep production infrastructure work such as Redis, PostgreSQL deployment, SSO credentials and scheduler
topology in the existing platform backlog. Preserve the recorded refresh-token cookie hardening task as
an auth dependency; a UI refactor does not complete it.

## 9. Acceptance and test matrix

| Journey / state | Component/contract checks | Browser acceptance |
| --- | --- | --- |
| Role home and navigation | Each supported role/capability combination; forbidden deep links; empty groups | Correct landing task, active nav and scope switch at all four widths |
| Registry and profile | Duplicate/consent/validation/conflict, deep-linked tabs and query reset | Search → register/review → profile → return, EN/HI, with no lost draft |
| Coach capture and offline | Queue ownership, auth pause, failed-write recovery, idempotent replay, correction semantics | Disconnect during entry, save locally, reconnect; change account; verify no cross-account replay |
| Station | Units/ranges, exceptional result hold, correction, next-athlete progression | Keyboard and touch entry on tablet/phone; denied camera has a usable ID fallback |
| Dashboard/case/DQ | Source/freshness, uncertainty and audited export; state transitions/reasons | Drill-down and Back preserve filters, selection and scope; visible evidence and completion |
| Video/AI/extraction | Pending/fallback/insufficient evidence, confirm-only persistence | Upload/retake/review/compare, failed processing recovery; no unexpected automatic acceptance |
| Family/governance | Child-specific state reset, consent, reasons, restricted fields | Hindi progress and requests; no other child's values in forms or responses |
| P22 | Missing/heterogeneous evidence, stale run, expired panel, fallback, response reasons | Full rubric-to-review journey and separate finalization; sensitive data absent from durable browser storage |
| Shared accessibility | Field associations, focus return, live status, accessible row actions and chart alternatives | Keyboard-only main journeys; NVDA Hindi/English checks; 200% zoom and no hidden primary action |
| Performance/PWA | Lazy boundaries preserved; retained memory/large lists checked | Production service worker/update/reconnect tests; heavy video/charts do not inflate the initial route |

Run affected component tests while developing, then repository-mandated regression at the slice/phase gate:

```text
pnpm exec vitest run --project web
pnpm --filter @khel/web typecheck
pnpm test
pnpm typecheck
pnpm lint
pnpm test:e2e
pnpm perf:bundle
```

Retain the existing **250 KB gzipped initial-JavaScript budget** in `scripts/bundle-budget.mjs`.
Measure chart/video route payloads and interaction timing separately; the initial-entry budget excludes
lazy chunks. Test production PWA output in addition to the current Vite-dev-server E2E configuration.
Add Firefox/WebKit smoke coverage where the test environment supports them, and real phone-browser
checks for camera, file upload and keyboard behavior. This is web validation, not Expo/native testing.

Fixtures belong in tests or demo seeds. Introduce screenshot baselines only after inspecting their
rendered output. Accessibility acceptance must address applicable WCAG 2.1 AA issues, including moderate
findings and manual checks; a serious/critical-only axe threshold is not a conformance certificate.

## 10. Validation record for this planning task

- Repository route/feature/component/client/test inventory and source review completed.
- No new browser screenshot audit, full regression, E2E or production bundle measurement was performed
  for this documentation-only task. W0 explicitly owns a fresh rendered baseline.
- `pnpm exec vitest run --project web` and `pnpm --filter @khel/web typecheck` initially stopped in pnpm's
  dependency check with a sandbox store-symlink `EPERM`, before either requested check ran.
- Direct TypeScript invocation, `node node_modules/typescript/bin/tsc --noEmit -p apps/web/tsconfig.json`,
  passed with exit code 0 at the review checkpoint.
- The initial direct Vitest attempt under the default Node 22.14.0 could not initialize workers for its 29 test files because
  the installed `undici` dependency failed during initialization; zero tests executed. A retry uses the
  already-installed Node 24.22.3 runtime, without changing application dependencies.
- The Node 24.22.3 retry passed **149 tests in 29 files**, exit code 0, in 167.73 seconds. Command:
  `<installed-node-24> node_modules/vitest/vitest.mjs run --project web --maxWorkers 2`.
  jsdom emitted canvas-context warnings; these tests do not verify actual chart rendering.
- All 28 relative document links resolve; 30 implementation task checkboxes remain open.

The record above describes the planning checkpoint. Subsequent implementation is tracked below;
product phase/task totals remain separate from this web backlog.

## 11. First web delivery — 2026-12-08

Implemented W1.2–W1.3 and W2.1–W2.3 (5 of 30 backlog tasks), plus parts of W1.1/W1.4:

- Role homes compose existing live Today, Portal and Dashboard views. Coach session work precedes
  secondary links; family homes retain child selection. Navigation is grouped, phone destinations
  follow the acting role, nested routes have one active parent, and scope controls work at every width.
- Account/position changes pause and drain queue replay, cancel queries and clear cached data before
  revalidating identity. Replay uses frozen credentials and verifies the exact account/position/scope.
  Unowned legacy writes remain quarantined. Sync details show current-owner pending/rejected records,
  transient retries, source links and confirmed local discard. Storage errors never claim success.
- Registration saves only placement details; session recovery excludes free-text notes. Drafts are
  tab-local, runtime validated, owner scoped and expire after 24 hours. Session versions and authorized
  placement/roster checks prevent stale recovery. Leaving a dirty form requires confirmation.
- A neutral PageHeader, controlled server-sort interface, explicit partial-dataset notices and nested
  row-action handling extend existing components. Alert, audit, data-quality and report state now uses
  validated URLs and browser history. Global sorting still requires supporting endpoint contracts.

Validation uses installed Node 24.22.3 and existing dependencies. Local browser checks use a separately
seeded PGlite database and isolated API/web ports (4115/5285); the fixture API has no scheduler. The
agent-browser CLI was unavailable, so installed Playwright/Chrome provided browser validation.

- 17 distinct Playwright checks passed across responsive, accessibility, workspace, coach offline-sync,
  sign-in and Hindi guardian suites. One new selector initially matched both language and position
  buttons; it was narrowed and the workspace suite passed on rerun.
  The browser recovery test also verifies leave/stay confirmation and restoration of attendance without
  retaining private session notes.
- Responsive coverage exercised 15 representative routes at 375/768/1280/1440 pixels. Four role homes
  were captured at all four widths in English and at 375 pixels in Hindi, explicitly waiting for the
  language change. No page errors or document overflow occurred in the final screenshot sweep.
  Coach phone home also passed dark/outdoor theme checks; screenshots were inspected after font loading
  and scroll reset.
- Existing serious/critical axe gates and keyboard focus checks passed. These checks do not establish
  complete WCAG conformance. Independent visual review passed for this delivery using the available
  same-provider evaluator; full audit details remain local review artifacts.
- All seven workspace TypeScript checks and repository ESLint passed. Production web build passed;
  initial JavaScript measured **234.0 KB gzipped**, below the existing 250 KB gate.
- Final full regression passed **900 tests in 139 files** in 245.28 seconds with four workers. The prior
  run passed 891 tests but one concurrent P22 test suite could not load its temporary translation imports.
  Selection-review tests were integrated with canonical shared locale files after their temporary
  translation imports disappeared in the concurrent P22 commit; all nine affected tests passed.

W0 remains partially open: no complete 64-route rendered/state matrix, comprehensive Hindi detail/dialog
matrix or permanent Node/pnpm fix is claimed. W1.1 still needs gallery/form coverage; W1.4 still needs
chart/export integration. W3–W7 remain open. Follow-up list work includes translated enum values and
more phone identity-column space. P22/video changes are separately owned. Production PWA, other browser
engines, physical-device checks and broader role/scope combinations remain rollout validation.
