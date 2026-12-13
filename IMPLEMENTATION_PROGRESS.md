# Abhyudaya — Implementation Progress

> Living log. Update immediately after each task and phase. Run `pnpm progress` to print the summary below
> from the task tables. Status values: ⬜ Not started · 🟦 In progress · ✅ Completed · ⛔ Blocked

## Summary

<!-- SUMMARY:START -->
| Item | Value |
| --- | --- |
| Overall completion | 94.5% |
| Phases completed | 23 / 27 |
| Tasks completed | 223 / 236 |
| Tasks in progress | 10 |
| Tasks blocked | 0 |
| Current active phase | P22 — AI Selection Stress Test |
| Tests (last full run) | 1025 passed / 0 failed (2026-12-09, Deployed QR journeys, wearables and match migrations) |
| Last updated | 2026-12-09 |
<!-- SUMMARY:END -->

## Project README — 13-12-2026

**Completed.** The [README](README.md) links the deployed app and walkthrough, illustrates the camera drill and explains setup for web and mobile. Verified the live Coach sign-in and the sample replay at one- and two-second holds. Local links and workspace commands were checked. The progress reporter passed 4/4 tests. This documentation update leaves application task counts unchanged.

## Custom camera drills and handovers — 09-12-2026

Custom camera drills, Living Handover and the presentation updates are ready for filming. The [chaptered jury video](docs/media/Abhyudaya-jury-walkthrough.mp4) and [recording guide](docs/recording-walkthrough.md) cover the two new features and existing role journeys. The [phase checklist](implementation/PHASE_30.md) records implementation and verification scope.

## Spoken training sessions

Web session entry now keeps a conversation beside the editable form. A clear group attendance statement marks the eligible roster. A matching headcount asks for confirmation, and a partial tally asks for names. Conflicting marks and ambiguous names get a follow-up. New drafts show missing duration, effort and schedule fields as blank until confirmed. Coaches can reply by typing, dictation, quick replies or direct form edits before saving.

Web session entry uses the configured Meta API key for microphone transcription and transcript drafting. Coaches can review the transcript, then choose **Fill the form** to apply session duration, effort, type and attendance. The API validates quoted evidence and matches athlete names against the squad locally. The form labels a rules-based fallback when Meta is unavailable. Selecting or changing a session template now keeps its name visible and applies its defaults.

The web voice panel offers on-device Whisper dictation when the browser speech service cannot connect. Coaches can also choose it directly. Setup loads the model without opening the microphone. A separate record button starts a clip of up to 30 seconds, and stopping adds the transcript to any existing text for review.

A public Hindi test clip produced a phonetic Latin-script transcript with word errors. Live microphone accuracy for Hindi, Hinglish and roster names still needs coach validation.

Web coaches can choose Hindi/Hinglish or Indian English and correct the transcript after dictation. Ambiguous names stay open for the coach to resolve. **Save session** records the reviewed entries. Coaches can also type the transcript when microphone access is unavailable.

## Landing page district map

The district chapter forms Uttar Pradesh from 75 particle clusters positioned at the project's approximate district headquarters. The outer points follow a simplified Natural Earth outline. The animated scene and its reduced-motion illustration share the same geography and open directly at `/welcome#chapter-districts`.

## Sign-in illustration

The sign-in sunrise scales with the branding panel's width. Its glow fades into the track and the lanes taper before the form, even when the demo persona list makes the page tall. Verified desktop light and dark themes, the Hindi layout at 1024 px, keyboard tab navigation and a 390 px phone with the demo personas loaded.

## Web integration follow-up

The web console and shared API apply the configured assessment retest window, default language for new accounts and export approval threshold. Institution overrides govern access to the scenario-planning pilot and WhatsApp delivery. Family inbox links open grievances and data requests for the relevant child.

Coach review PDFs use the selected quarter and include the athletes assigned to the coach during that period. Expected session counts use the timetable currently on file, which the report explains in English and Hindi.

## Strategic planning follow-up

Completed the public landing page's Rise-to-dawn transition. The particles and static poster fade into the same horizon color as the sunrise. Verified scrolling both ways on desktop and phone, including reduced motion.

Completed the [signed-in console redesign](docs/design/console-visual-polish-plan.md). The toolbar switches between warm light and charcoal dark themes. Home shows the real coach timetable, enrolments and attendance. Dashboard figures share one grid, the rail uses a slim scrollbar, and the athlete video form groups its file and cancellation controls. Verified Home with all seven demo roles, desktop and phone layouts, Hindi, outdoor and forced colors.

Completed (P18 follow-up): styled the native video file chooser as a button in the capture form. All 8 focused video tests passed.

Completed the [conversational competition roadmap](implementation/PHASE_24.md). All roles can use the chat. Scoped coach and athlete reports include event targets, registered coaching assignments, dated preparation checkpoints and PDF export.

The operational pilot implements scoped evidence, saved analyses, camp allocation, English/Hindi queries, optional Meta explanations, independent review, milestone tracking and PDF export. Production rollout and validation gates are tracked in the [phase notes](implementation/PHASE_23.md).

## Documentation follow-up (2026-12-08)

* Completed: [technology, architecture, models and offline-sync guide](docs/TECH_STACK_ARCHITECTURE_MODELS_AND_OFFLINE_SYNC.md), checked against package manifests, adapters, model settings, shared analytics, mobile sync and the web queue. Records differences from older plans, including rule-based voice parsing and separate web/mobile sync paths. This is documentation work after P21; implementation task totals stay unchanged.
* Validation: all 56 local source links resolve; Markdown structure and `git diff --check` pass. Runtime tests/typechecking/lint were not rerun for this documentation-only change; the last recorded full suite remains 814 passed / 0 failed. Prettier could not run because pnpm and local dependencies are unavailable in this checkout.

## Outstanding issues

| ID | Phase | Issue | Status |
| --- | --- | --- | --- |
| I-01 | P03 | 35 foreign keys that cascade/null on delete had no index. Fixed in migration 0001 (450ac14); a DB test now fails on any new unindexed cascading FK. | Resolved |
| I-02 | P03 | Demo history was 16 weeks of attendance / ~16 months of tests. Now ~18 months of both (0833de7); full seed 1,188 athletes, 68k results, 291k attendance rows in ~43 s. | Resolved |
| I-03 | P03 | Planted analytics outcomes (stalled/declining status, DQ score drop, talent flag) can only be asserted once the P10 engine exists; P03 tests assert the raw planted data only. | Resolved (P10 analytics test asserts the planted stall; P20 E2E finds the DQ issue and talent watchlist on a fresh seed) |
| I-04 | P03 | Only the embedded PGlite path is tested; the production `pg` driver path (`DATABASE_URL`) has never run against a real PostgreSQL server (none available on this machine). Verify in CI with a Postgres service before P20. | Open |
| I-05 | P03 | Root `pnpm db:*` scripts print a harmless "No projects matched the filters" warning before running correctly; suspected cause is the parentheses in the workspace folder name (unconfirmed). | Open |
| I-06 | P03 | Demo reset fixes found after phase close: `db:seed:demo` had no guard against running twice (expected to fail on unique phone numbers; not reproduced), and reset deleted demo audit events (would break the hash chain once audit logging exists). Both fixed in 0833de7 with tests. | Resolved |
| I-07 | P04 | Audit chain cannot detect deletion of the newest events (tail truncation); needs periodic checkpoints stored outside the DB. | Open (P19) |
| I-08 | P04 | Rate-limit counters are in-memory; multiple API instances need a shared store (Redis). | Open (FINAL_REPORT §5) |
| I-09 | P04 | Access tokens stay valid up to 15 min after a position transfer/deactivation (refresh tokens are revoked at once). | Accepted |
| I-10 | P04 | Government SSO (OIDC) not implemented; needs department IdP credentials [C]. | Open |
| I-11 | P05 | Responsive Playwright suite (375/768/1280) not automated yet; checked by hand in Chrome. | Resolved (P20 e2e/tests/10-responsive) |
| I-12 | P05 | Web keeps tokens in localStorage; refresh token should move to an httpOnly cookie. | Open (FINAL_REPORT §5) |
| I-13 | P05 | First load ~215 KB gzipped, much of it Zod via @khel/core; needs a performance budget. | Resolved (P20: Zod and Hindi out of the entry, 221 KB against a 250 KB gate, `pnpm perf:bundle`) |
| I-14 | P05 | CORS allowed only GET/HEAD/POST, so browser writes failed; inject tests could not see it. | Resolved (preflight test) |
| I-15 | P07 | New mobile screens (athlete profile, ID card scan, consent-aware attendance) are typechecked and their logic is unit-tested, but have not been run on a phone or in Expo Go; camera scan needs a real device. | Open (P20) |
| I-16 | P07 | Imported athletes arrive without consent; each needs guardian OTP consent on the profile before training or tests can be recorded. | Accepted |
| I-17 | P07 | Web component tests timed out under full-suite load (Testing Library's 1 s wait). Shared setup now waits up to 5 s; two full runs clean. | Resolved (f8e61ac) |
| I-18 | P20 | The job scheduler runs in every API process; scaling out needs it on one instance only (docs/deployment.md). | Open (FINAL_REPORT §5) |
| I-19 | P20 | `pnpm audit --prod`: 4 moderate advisories, all transitive (uuid, glob via exceljs/archiver; minimatch via expo tooling). | Accepted (re-check each release) |
| I-20 | P20 | Performance is gated for a single client on the demo data; a concurrent load test against PostgreSQL is still to do. | Open (FINAL_REPORT §5) |
| I-21 | P21 | `FIELD_ENCRYPTION_KEY` was documented as encrypting sensitive fields, but no code reads it. The deployment guide now says it is reserved; field-level encryption is still to build. | Open (FINAL_REPORT §4) |
| I-22 | P21 | The SMS DLT and WhatsApp template lists ship empty; the HTTP and Cloud adapters refuse unlisted templates, so the Directorate must register them (including `guardian_monthly`) before switching providers on. | Open [C] |
| I-23 | P21 | The guardian summary claims each month before sending, so a crash part way leaves the remaining families without that month's message (never a duplicate). | Accepted |
| I-24 | P21 | The progress-reporter test pinned 20 phases / 181 tasks and failed once phase 21 was added; the per-task suites did not include `scripts/`. Updated to 21 / 192. | Resolved |

## Test results log

| Date | Scope | Passed | Failed | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-06 | P01 full suite | 4 | 0 | progress reporter tests |
| 2026-12-06 | P02 full suite | 26 | 0 | core ids/time/text/schemas, i18n parity |
| 2026-12-06 | P03 full suite | 41 | 0 | 15 new DB tests (migrations, sync trigger, reference idempotency, mapping weights, demo determinism, planted cases, reset, constraints); full demo seeds 1,188 athletes / ~158k rows in 28 s on PGlite; typecheck + lint clean. Paused after P03 at user request. |
| 2026-12-06 | P03 follow-up full suite | 43 | 0 | +2 DB tests (FK index rule, double demo seed) and a stronger reset test (populated plain-id tables, real records, audit log kept); typecheck + lint clean; CLI seed twice + reset verified at full scale. |
| 2026-12-06 | P04 full suite | 94 | 0 | 44 API tests (auth flows, refresh reuse, devices/PIN, full role x capability matrix over HTTP, scope/relationship/break-glass, masking, audit chain tamper detection, idempotency, ETag, rate limit, config, user admin) + 7 api-client + 2 client-contract; real server checked with curl on full demo DB; typecheck + lint clean. |
| 2026-12-06 | P05 full suite | 133 | 0 | 30 web tests (components, chart presets, guards, capability nav, Hindi toggle, OTP and official sign-in, settings editor, IndexedDB queue) + 3 search API + 1 CORS preflight + 5 core stats. Checked in Chrome against the real API on demo data at 375/768/1280 px; found and fixed a CORS bug blocking all browser PUT/PATCH/DELETE, a stale settings history and a misleading offline message. |
| 2026-12-06 | P06 full suite | 179 | 0 | typecheck and lint clean; mobile 26 tests; offline record and sync verified in the Expo web build |
| 2026-12-06 | P07 full suite | 254 | 0 | registry API, web screens, mobile scan and consent-aware attendance; two clean full runs |
| 2026-12-07 | P08 full suite | 308 | 0 | 3 consecutive full runs; typecheck and lint clean; voice parser held-out 94/96 fields |
| 2026-12-07 | P09 full suite | 351 | 0 | Test library versions, batteries, test days with station, result checks shared by web, phone and server, exceptional-result verification, due lists, bilingual score sheets, offline mobile test day |
| 2026-12-07 | P10 full suite | 402 | 0 | Core analytics maths, run job, API, sync, web Performance tab, mobile metrics |
| 2026-12-07 | P11 full suite | 431 | 0 | Dashboard API, goals and roadmap, history, web dashboard/goals/history tabs, mobile metric grid and goals |
| 2026-12-07 | P12 full suite | 469 | 0 | Calendar, results, verification, bouts, Glicko-2, normalisation, AI sheet extraction; web + mobile |
| 2026-12-07 | P13 full suite | 509 | 0 | Rule engine with one open case per subject and type, routing and escalation, quiet-hours delivery with opt-outs and digest, web inbox and rule admin, mobile inbox with offline cache |
| 2026-12-07 | P14 full suite | 541 | 0 | 72 files; typecheck and lint clean; 32 new tests (core 9, api 14, api-client 1, web 4, mobile 4) |
| 2026-12-07 | P15 full suite | 579 | 0 | 77 files; typecheck and lint clean; coach index, funnel, plans, requests, anonymous survey, web and phone |
| 2026-12-07 | P16 full suite | 613 | 0 | 81 files; typecheck and lint clean; +34 tests (core 10, api 13, client 1, web 6, mobile 4) |
| 2026-12-07 | P17 full suite | 671 | 0 | Role dashboards (web and phone), facility monitoring, data-quality workbench, scheduled bilingual PDF reports, watermarked exports with Directorate approval; typecheck and lint clean |
| 2026-12-07 | P18 full suite | 712 | 0 | Pseudonymised, grounded AI narratives with template fallback and approval; athlete summary and report narratives; jump, reps and sprint maths in core; consent-gated video API with server-side measurement, confirmation into results and retention purge; web review tool with MediaPipe; phone capture and summary |
| 2026-12-08 | P19 full suite | 739 | 0 | Portal (web+mobile), consent withdrawal, grievances, DPR, consent registry, master data and weights editors, feature flags, audit search, full export, demo reset |
| 2026-12-08 | P20 full suite | 757 | 0 | Vitest 757/757 in 112 files; Playwright 20/20 on a fresh demo DB (smoke + 8 stories, responsive x4 viewports, axe WCAG 2.1 AA + keyboard, API p95); first load 221 KB (gate 250); security sweep over every route; secrets 0; typecheck and lint clean; FINAL_REPORT.md |
| 2026-12-08 | P21 full suite | 814 | 0 | 123 files in 236 s; typecheck and lint clean. New: audit-check job, messaging adapters, pass-around effort, results import, export restore round trip, idle sign-out, profile corrections, guardian summary, what works, video comparison |
| 2026-12-08 | P06 PIN redesign full suite | 824 | 0 | Vitest, 125 files. Workspace typecheck and lint passed. |
| 2026-12-08 | Competition planning workspace regression | 834 | 0 | Node 24, 128 files. All 21 Playwright scenarios passed on the final seed. Workspace types, lint, PWA build and PostgreSQL 18 concurrency smoke passed. |
| 2026-12-08 | Conversational roadmap regression | 843 | 0 | Node 24, 130 files. All 23 browser scenarios passed across the suite and the isolated rerun. Eight workspace type checks, lint, PWA build, PDF review and mobile chat accessibility passed. |
| 2026-12-08 | P22 usable web workflow — full working tree | 882 | 0 | 134 files; 27 focused API/core/platform checks also passed after final worker/export/replay changes. All workspace type checks, source ESLint, web production build and 234 KB / 250 KB bundle budget passed. Live browser workflow and 1440/768/375px checks passed; Muse Spark passed synthetic-only grounding check. Concurrent web work was present. |
| 2026-12-08 | Web UI first delivery — full regression | 900 | 0 | 139 files in 245.28 s on Node 24; 17 distinct Playwright checks passed across responsive, accessibility, workspace/draft recovery, coach offline sync and Hindi guardian flows. All seven workspace typechecks, repository lint, production web build and 234.0 KB / 250 KB entry budget passed. Earlier full run: 891 passed and one P22 test-file import failure; canonical locale imports fixed it, 9 targeted tests passed, then this clean full run passed. |
| 2026-12-08 | Merged competition planning and selection review | 921 | 0 | 145 files on Node 24. All eight targeted Playwright scenarios passed. Both migration histories upgraded successfully in PGlite. Workspace type checks, lint and production web build passed. |
| 2026-12-08 | Signed-in console visual refresh | 943 | 0 | The initial workspace run passed 942 of 943 tests. After correcting the assertion for whitespace between the two visible scripts in the brand link, the full web suite passed all 205 tests. All 28 active Playwright scenarios passed across the full run and four accessibility reruns. Seven optional screenshot crawlers were skipped. Dark-mode axe checks passed on four screens. Workspace types, lint and the 243.2 KB / 250 KB gzipped first-load budget passed. |

| 2026-12-08 | Landing sunrise transition | 943 | 0 | All 148 test files passed. The new Playwright check passed on a reduced-motion phone. Chrome checks also covered the animated desktop and phone views. Workspace type checks, lint and production build passed. |
| 2026-12-08 | Web integration follow-up | 952 | 0 | All 148 Vitest files passed. Playwright passed 29 functional checks. The district dashboard measured 424 ms p95 during the concurrent run and 148 ms on a separate run against the 400 ms limit. Seven opt-in screenshot checks were skipped. Workspace type checks, lint and the production web build passed (243.5 KB gzipped). |
| 2026-12-08 | Sign-in sunrise | 952 | 0 | All 148 Vitest files passed. Both sign-in Playwright checks passed, covering the glow bounds, phone overflow and accessibility. Chrome also verified forced colors. Workspace type checks, lint and the production web build passed (243.8 KB gzipped). |
| 2026-12-09 | Landing district map verification | 952 | 0 | All 148 Vitest files and both landing Playwright tests passed. Chrome verified the chapter link in animated and reduced-motion views at 1440 and 390 px. Workspace type checks, lint and the 245.3 KB gzipped first-load bundle passed. |
| 2026-12-09 | Web spoken training sessions | 962 | 0 | All 148 Vitest files and both coach-session Playwright tests passed. Chrome used simulated speech with the real API to fill, correct, save and reload a session. Workspace type checks, lint and the production build passed. First-load JavaScript was 245.7 KB gzipped. |
| 2026-12-09 | Web microphone recovery | 963 | 0 | All 148 Vitest files passed. Chrome transcribed synthetic English audio with the actual on-device model after a simulated browser service outage. The real API filled a 60-minute session in both dev and production builds. Verified setup in the Coach preview. Workspace type checks, lint and the 246.0 KB gzipped first-load bundle passed. |
| 2026-12-09 | Web Meta session entry and template selection | 968 | 0 | All 149 Vitest files and both coach Playwright workflows passed. In Chrome, live Meta transcribed an English clip and drafted the corrected English and mixed Hindi/Hinglish text as 45 minutes at effort 8 and 90 minutes at effort 7. Switching templates kept the selection visible. Drafting made no session saves. Workspace type checks, lint and the 246.8 KB gzipped first-load bundle passed. |
| 2026-12-09 | Web session clarification chat | 981 | 3 | Full shared-checkout run across 154 files during concurrent development. All three initial failures outside session entry passed on rerun (12 tests). The 53 focused checks, including four new chat checks collected after the full run began, and both coach browser workflows passed. Chrome verified 18 roster selections after confirmation, and an isolated Fastify and live Meta run verified the Hindi effort reply. Workspace type checks and scoped lint passed. |
| 2026-12-09 | P25 custom drills, Living Handover and filming | 1001 | 0 | Full Vitest run across 158 files. All 35 browser stories passed on fresh demo data. All seven role audits completed across 344 route and viewport checks. Final live district p95 was 125 ms against 400 ms. Workspace typechecks, lint and Android export passed. Production first-load JS was 246.2 KB gzipped against 250 KB. |
| 2026-12-08 | Wearable pilot regression | 955 | 0 | 155 Vitest files with two workers. The focused run passed 17 wearable tests including OAuth, Android replay and offline erasure, plus four progress-tracker checks. All 29 runnable Playwright checks passed across the original run and targeted rerun, with 7 opt-in screenshots skipped. The production web entry measured 244.2 KB (budget 250 KB). An athlete downloaded a 12,961-byte PDF on the running local demo at 390 px without horizontal overflow. |
| 2026-12-09 | Athlete profile fitness tracker | 959 | 0 | 156 Vitest files passed. All 30 runnable Playwright checks passed, including the coach profile on a phone and the athlete portal. Seven optional screenshots were skipped. Workspace types, lint and production web build passed. |
| 2026-12-09 | QR journey links | 961 | 0 | All 156 Vitest files and 32 runnable browser checks passed. Seven optional screenshot checks were skipped. Workspace types, lint and production build passed. Rendered athlete and coach cards independently decoded to working signed URLs. |
| 2026-12-09 | Hosted QR release before match integration | 973 | 0 | Full suite across 158 files. All 32 runnable browser checks passed, including sign-in after a scan for each card type and the wearable views. Seven optional screenshot checks were skipped. |
| 2026-12-09 | Deployed QR journeys, wearables and match migrations | 1025 | 0 | All 166 Vitest files passed. The final integration also passed four phone browser scenarios, workspace type checks, lint and the production build. First-load JS measured 249.3 KB gzipped. On Render, both synthetic cards decoded and opened the correct dated history after a fresh sign-in. The assigned demo coach could load the athlete's tracker. |

## Phase log

Hosted QR follow-up. Cards use the public Render homepage with the signed journey in its URL fragment. Both rendered demo cards decoded to the public host. After the match-analysis merge, 85 focused checks passed, including database upgrades from the deployed match and local wearable histories.

P03 deployment seed follow-up (2026-12-08). The demo seed applies migrations and reference updates on deploy, then loads the synthetic dataset only when it is absent. Verified first-run and rerun CLI behavior on a disposable PGlite database. A regression test reproduced the Render foreign key error in the explicit reset and confirmed that a rerun preserves the demo institution and its real coach. Database type checking and lint for the changed files passed.

### Implementation — Mobile PIN redesign

The P06 PIN screens now share a safe-area layout and a three-column keypad. Setup and confirmation show the current step. Verified the bilingual flow through demo SMS sign-in, mismatched codes, offline unlock and PIN recovery in the Expo web build. The Android bundle exported successfully.

The separate desktop web-console Playwright run on the PIN branch passed 6 of 20 tests. Several flows timed out waiting for sign-in, pages or saves, and the performance check received HTTP 404 for an athlete dashboard.

### Implementation — Web UI first delivery

2026-12-08: **First delivery completed.** W1.2–W1.3 and W2.1–W2.3 are complete (5 of the 30 web backlog
tasks), with partial W1.1/W1.4 work. Role homes now prioritize real work; grouped navigation and acting
scope work on phones. Account/position changes clear scoped caches and pause owner-bound queue replay.
Sync recovery supports rejected-write reasons, safe retries and confirmed discard. Registration/session
forms have validated, limited, 24-hour tab-local recovery and unsaved navigation protection. Shared table
notices distinguish loaded rows from all matches; alerts, audit, reports and data-quality filters/tabs
retain URL/history state. English/Hindi copy lives in the shared locale package.

Verified 900 tests in 139 files, all workspace typechecks, repository lint, production build and the
234.0 KB entry bundle. All 17 selected browser checks passed. Rendered review covered four role homes,
375/768/1280/1440 widths, Hindi phone layouts, scope/More controls and dark/outdoor phone themes.
Independent visual review passed using the available same-provider evaluator. Browser fixtures use an
isolated seeded PGlite DB, API 4115 without scheduler and web 5285. Screenshots/logs remain under
`.data/web-ui-review/final` and `.data/web-ui-*` locally. A concurrent P22 test import of removed temporary
locale files was corrected to the canonical shared locales; all other P22/video work was preserved.
No native-mobile behavior changed. W0/W1 remain partial; W3–W7 and production PWA/real-device/broader
browser verification remain open in [the plan](docs/WEB_UI_IMPLEMENTATION_PLAN.md). Product phase/task
completion totals are unchanged by this web backlog delivery.

2026-12-08: **Planning completed.** [Web UI implementation plan](docs/WEB_UI_IMPLEMENTATION_PLAN.md)
records the review of 64 routes and 19 feature areas, 13 code-grounded findings, and 30 tasks across eight
delivery stages with dependencies and acceptance gates. Scope is web UI only, including responsive
web/PWA; native mobile work is excluded. Existing video/P22 changes were preserved. Web baseline:
149 tests passed in 29 files using installed Node 24.22.3; direct web TypeScript check passed. The default
pnpm/store and Node 22 test-startup issues are documented in the plan. All 28 relative plan links resolve.
No application behavior or phase completion counts changed; no new browser audit or full regression
was performed for this documentation-only task.

The web push-up challenge card now puts the approved cue and the follow-up action first. Completed sets show matched attempts and before-and-after counts beside the replay action. Verified all 851 workspace tests, web type checking, feature lint and the production web build. Browser checks covered the approved and completed states, desktop, tablet and phone widths, and the Hindi phone layout.

Push-up Breakthrough Coach now matches individual attempts, saves one coach-approved cue, and compares a fresh set with the baseline. The web replay seeks both recordings to the same movement phase. The athlete portal and phone provide English and Hindi cues and measured outcomes. Verified 47 focused video and language tests, the scoped replay API, the production web build, the Android export, the configured Muse Spark model on synthetic measurements and synchronized playback in Chrome. Coach-labelled paired recordings and physical-device voice checks remain pilot work. The full working-tree run passed 845 of 847 tests. Both failing suites passed on rerun after the nested-route test fix and the concurrent selection-module fix.

### Implementation — AI Selection Stress Test

2026-12-08: **Phase 22 in progress.** The first increment implements rubric/evidence/finding schemas,
validated reference settings, a deterministic comparison engine and constrained scenario calculations.
Selection reads/writes now enforce owning state/division scope, recheck panel conflicts, lock event writes,
advance review revisions and prevent repeated finalization notifications. Legacy events require explicit,
transactionally audited scope reconciliation. Migrations 0008/0009 were verified on fresh PGlite test DBs;
the live database was not migrated. See [Phase 22](implementation/PHASE_22.md) for the deployment procedure.

Validation: 17 new tests pass; the final focused run passed **42/42 in five files**, including all talent
tests, the security sweep and progress reporter. All eight workspace type checks and ESLint passed.
The full run recorded **848 passed / 1 failed in 130 files**: the sole failure was the concurrently edited
video route security-sweep fixture, which passed in the subsequent focused run after its owner corrected
nested route-ID substitution. A second full run was not performed; Phase 22 is not marked complete.
Real PostgreSQL concurrency and browser E2E remain pending. Concurrent video work remains separate.
Foundation code committed as `6a0e981` (`feat(talent): establish selection review contracts and scoped access`).

The second increment delivers an accessible **Stress Test** workspace inside selection events: approved
rubrics, normalized assessment snapshots, durable reviews, grounded AI priority, masked evidence,
weight comparisons, panel responses, review closure and JSON packs. Migration 0010 and the new reference
setting were applied to the existing local demo database; its API was reloaded from current workspace code.
The configured Muse Spark provider passed a live check with entirely synthetic findings. Demo consent
was not changed; ordinary demo reviews correctly show the evidence-only fallback.

Validation so far: 7 backend workflow/AI tests; 9 review component tests and 4 existing talent component
tests; real API/browser approval → review → scenario → export passed at 1440/768/375px. Independent visual
evaluation passed on the second round. All workspace type checks and source ESLint passed after concurrent
web edits settled. Full regression passed **882/882 tests in 134 files**. Final focused API/core/platform
checks passed **27/27**. Production build and its **234 KB / 250 KB** initial-load budget passed.
Remaining Phase 22 work includes document extraction, automatic scenario exploration, PDF formatting,
retention/purge, mandatory-review finalization policy, PostgreSQL validation and the department pilot.
Usage and configuration: [Selection Stress Test](docs/selection-stress-test.md).

Side-view push-up reviews flag sustained hip drops and lifts within detected reps, with timestamp jumps on web and intervals in mobile reports. Tested geometry, tracking gaps, insufficient coverage, API persistence, coaching evidence and timestamp selection. The actual local recording yielded five assessable reps and no sustained deviation. The 43 focused tests, affected type checks, lint, web build and Android export passed.

Push-up coaching now teaches the athlete how to perform the next set, with three movement cues and a progression check. Previously saved short reviews regenerate on the first visit. Verified the API, web rendering and translations with 24 focused tests, affected workspace type checks, lint, the web production build and Android export.

Push-up coaching: saved rep durations, elbow angles and classifications now drive next-set advice on web and mobile. A clean set gets a progression cue; a missed depth or tempo target gets a corresponding practice variation. Verified the existing five-rep draft in Chrome, 39 focused tests, type checks, lint, the web build and the Android bundle export.

Meta push-up coaching is implemented on web and mobile. The shared server endpoint checks video access and consent, uses anonymous measurements, and saves separate English and Hindi advice for each analysis. Verified live model output in both languages and the saved five-rep set in the browser. The full regression run passed 822 tests. A separate focused run including the new legacy-data and anonymization cases passed 19 tests. Affected workspace type checks, lint, the web production build and Android export passed.

Post-P21 video work: the first push-up feedback increment adds depth and tempo cues to web review and recent confirmed sets on mobile. Rectangular-frame angle and occlusion regression tests cover the shared calculations. This uses existing assessment outputs and permissions. Physical-device review and real-clip accuracy checks remain open.

Push-up follow-up: web and mobile capture now require an explicit exercise choice. Web review counts push-ups in one action and detects a missing repetition cycle before saving a measurement. Verified on one 20.65-second local clip in Chrome: 5 counted repetitions, one analysis request, unconfirmed draft. The 37 focused video and localization tests, affected workspace type checks, lint, web production build, and Android bundle export passed.

| Phase | Status | Started | Completed | Commit |
| --- | --- | --- | --- | --- |
| P01 Foundation and tooling | ✅ | 2026-12-06 | 2026-12-06 | d91eddb |
| P02 Shared core and i18n | ✅ | 2026-12-06 | 2026-12-06 | see git log |
| P03 Database, migrations, seeds | ✅ | 2026-12-06 | 2026-12-06 | f5ddfa4 |
| P04 API platform | ✅ | 2026-12-06 | 2026-12-06 | 5b86f4c |
| P05 Web shell and Khel UI | ✅ | 2026-12-06 | 2026-12-06 | bddfe86 |
| P06 Mobile shell and offline sync | ✅ | 2026-12-06 | 2026-12-06 | 78f0cc8 |
| P07 Registry and identity | ✅ | 2026-12-06 | 2026-12-06 | f82b561 |
| P08 Training log and voice entry | ✅ | 2026-12-06 | 2026-12-07 | 6d24038 |
| P09 Assessments and test day | ✅ | 2026-12-07 | 2026-12-07 | 5243f5e |
| P10 Analytics engine and four performance metrics | ✅ | 2026-12-07 | 2026-12-07 | 98fa5e8 |
| P11 Athlete profile, dashboard, goals and roadmap | ✅ | 2026-12-07 | 2026-12-07 | 2e4e161 |
| P12 Competitions and result extraction | ✅ | 2026-12-07 | 2026-12-07 | 19406b2 |
| P13 Alerts, cases, interventions, notifications | ✅ | 2026-12-07 | 2026-12-07 | 81a6b08 |
| P14 Talent pipeline, selection and trials | ✅ | 2026-12-07 | 2026-12-07 | 4708533 |
| P15 Coach development and coach dashboard | ✅ | 2026-12-07 | 2026-12-07 | 9e0468a |
| P16 Gamification for athletes and coaches | ✅ | 2026-12-07 | 2026-12-07 | 0f34124 |
| P17 Dashboards, reports, facilities, data quality | ✅ | 2026-12-07 | 2026-12-07 | 0f4f9e1 |
| P18 AI narratives and video analysis | ✅ | 2026-12-07 | 2026-12-07 | 1088afe |
| P19 Athlete/guardian portal, privacy and administration | ✅ | 2026-12-08 | 2026-12-08 | d5ff107 |
| P20 Hardening, regression and final report | ✅ | 2026-12-08 | 2026-12-08 | 7c98453 |
| P21 PRD gap closure | ✅ | 2026-12-08 | 2026-12-08 | 814 passed / 0 failed |

---

## Task tracker

### P01 — Foundation and tooling
| Task | Title | Status |
| --- | --- | --- |
| P01-T01 | Git repo, ignore rules, editorconfig, .env.example | ✅ |
| P01-T02 | pnpm workspace and root scripts | ✅ |
| P01-T03 | TypeScript base config, ESLint, Prettier | ✅ |
| P01-T04 | Vitest workspace | ✅ |
| P01-T05 | docs/: PRD, ADR-0001 stack, ADR-0002 sync | ✅ |
| P01-T06 | Planning documents (AGENTS, plan, progress, phase docs) | ✅ |
| P01-T07 | `pnpm progress` terminal reporter | ✅ |
| P01-T08 | Toolchain smoke test | ✅ |
### P02 — Shared core and i18n
| Task | Title | Status |
| --- | --- | --- |
| P02-T01 | packages/core scaffold | ✅ |
| P02-T02 | Role and status code types | ✅ |
| P02-T03 | UUIDv7 and permanent human IDs with Verhoeff check digit | ✅ |
| P02-T04 | Zod entity schemas | ✅ |
| P02-T05 | Date, age, IST, Indian number utilities, relative-age quarter | ✅ |
| P02-T06 | Transliteration-aware name normalisation and similarity | ✅ |
| P02-T07 | packages/i18n en/hi bundles and parity test | ✅ |
| P02-T08 | Unit tests | ✅ |
### P03 — Database, migrations, seeds
| Task | Title | Status |
| --- | --- | --- |
| P03-T01 | Drizzle with PGlite/pg client factory | ✅ |
| P03-T02 | Identity and governance schema | ✅ |
| P03-T03 | Registry schema | ✅ |
| P03-T04 | Training, assessment, video schema | ✅ |
| P03-T05 | Competition, analytics, alerts, talent, coaching, gamification, narrative, report, outbox, sync schema | ✅ |
| P03-T06 | Migrations, runner, test DB helper | ✅ |
| P03-T07 | Reference seed loader and data files | ✅ |
| P03-T08 | Deterministic demo data generator and reset | ✅ |
| P03-T09 | Database tests | ✅ |
### P04 — API platform
| Task | Title | Status |
| --- | --- | --- |
| P04-T01 | App factory, env config, DB plugin, health | ✅ |
| P04-T02 | RFC 9457 errors, request IDs, logging | ✅ |
| P04-T03 | Auth: OTP, password+OTP, JWT, rotating refresh, device binding, PIN | ✅ |
| P04-T04 | Users, positions, roles, demo persona switch | ✅ |
| P04-T05 | Policy module: capabilities, scopes, relationships, field masking, break-glass | ✅ |
| P04-T06 | Hash-chained audit plugin and verifier | ✅ |
| P04-T07 | OpenAPI 3.1, Swagger UI, contract test | ✅ |
| P04-T08 | Rate limits, idempotency keys, ETags | ✅ |
| P04-T09 | Config service with change log | ✅ |
| P04-T10 | packages/api-client | ✅ |
| P04-T11 | Tests | ✅ |
### P05 — Web shell and Khel UI design system
| Task | Title | Status |
| --- | --- | --- |
| P05-T01 | Vite, React, Tailwind, tokens (light/dark) | ✅ |
| P05-T02 | Base components | ✅ |
| P05-T03 | Data components: DataTable, FilterBar, KPI tile, PercentileBar, StatusChip | ✅ |
| P05-T04 | Chart wrapper with table view; trajectory, funnel, interval plots | ✅ |
| P05-T05 | App shell: role nav, search, scope switcher, language, notifications, offline banner | ✅ |
| P05-T06 | Auth screens and route guards | ✅ |
| P05-T07 | i18n wiring and Noto fonts | ✅ |
| P05-T08 | PWA and IndexedDB offline queue | ✅ |
| P05-T09 | Demo watermark and persona switcher | ✅ |
| P05-T10 | Component and responsive tests | ✅ |
### P06 — Mobile shell and offline sync
| Task | Title | Status |
| --- | --- | --- |
| P06-T01 | Expo scaffold and navigation | ✅ |
| P06-T02 | Theme, components, outdoor contrast mode | ✅ |
| P06-T03 | OTP and PIN auth, secure storage | ✅ |
| P06-T04 | Local SQLite repositories | ✅ |
| P06-T05 | Sync engine: outbox, push, pull, conflicts, backoff | ✅ |
| P06-T06 | API sync module: scoped pull, idempotent push, tombstones | ✅ |
| P06-T07 | Offline banner, sync state, i18n | ✅ |
| P06-T08 | Tests | ✅ |
### P07 — Registry and identity
| Task | Title | Status |
| --- | --- | --- |
| P07-T01 | Institutions, facilities, Facility Index | ✅ |
| P07-T02 | Athlete registration and permanent State Athlete ID | ✅ |
| P07-T03 | Coach registration, permanent Coach ID, qualifications, assignments | ✅ |
| P07-T04 | Squads, enrolments, transfers, guardians | ✅ |
| P07-T05 | Consent capture, withdrawal, gating | ✅ |
| P07-T06 | QR codes and bilingual ID cards | ✅ |
| P07-T07 | Duplicate detection, merge and override | ✅ |
| P07-T08 | Bulk CSV/XLSX import with dry run | ✅ |
| P07-T09 | Filter-based athlete and coach search | ✅ |
| P07-T10 | Web registry screens | ✅ |
| P07-T11 | Mobile registry screens and QR scan | ✅ |
| P07-T12 | Tests | ✅ |
| P07-T13 | Scannable links to athlete and coach journeys | ✅ |

### P08 — Training log and voice entry
| Task | Title | Status |
| --- | --- | --- |
| P08-T01 | Sessions and load | ✅ |
| P08-T02 | Attendance, late-entry approval, edit history | ✅ |
| P08-T03 | Attendance summaries and absence streaks | ✅ |
| P08-T04 | Injuries with field-level medical notes | ✅ |
| P08-T05 | Wellness check-ins | ✅ |
| P08-T06 | Voice entry to draft session log | ✅ |
| P08-T07 | Web Today, attendance, session, load, injuries | ✅ |
| P08-T08 | Mobile Today, roster, session, voice | ✅ |
| P08-T09 | Tests | ✅ |

### P09 — Assessments and test day
| Task | Title | Status |
| --- | --- | --- |
| P09-T01 | Versioned test library | ✅ |
| P09-T02 | Batteries and auto-resolution | ✅ |
| P09-T03 | Events, conditions, attempts, scoring rules, method adjustment | ✅ |
| P09-T04 | Plausibility and outlier validation, append-only corrections | ✅ |
| P09-T05 | Exceptional result hold and verification | ✅ |
| P09-T06 | Schedules, due and overdue lists | ✅ |
| P09-T07 | Printable score sheets and evidence photo | ✅ |
| P09-T08 | Web test library and test-day station | ✅ |
| P09-T09 | Mobile offline test day with instant feedback | ✅ |
| P09-T10 | Tests | ✅ |

### P10 — Analytics engine and four performance metrics
| Task | Title | Status |
| --- | --- | --- |
| P10-T01 | LMS norms, percentiles, provisional labels, norm fitting | ✅ |
| P10-T02 | Conditional progress, RCI, composite | ✅ |
| P10-T03 | Status classification with versioned thresholds | ✅ |
| P10-T04 | Strength/Power, Speed, Endurance, Agility/Mobility metric engine | ✅ |
| P10-T05 | Benchmarks, gaps, time-to-target, focus-area rules | ✅ |
| P10-T06 | Maturity offset, relative age, maturity-adjusted percentiles | ✅ |
| P10-T07 | Data-quality checks and Institution DQ score | ✅ |
| P10-T08 | Analytics run job, recompute on correction, provenance | ✅ |
| P10-T09 | Analytics API and "How was this calculated?" | ✅ |
| P10-T10 | Golden-value and parity tests | ✅ |

### P11 — Athlete profile, dashboard, goals and roadmap
| Task | Title | Status |
| --- | --- | --- |
| P11-T01 | Athlete dashboard aggregate API | ✅ |
| P11-T02 | Goals and development roadmap API | ✅ |
| P11-T03 | Training and assessment history API | ✅ |
| P11-T04 | Web athlete profile with four metric cards and details | ✅ |
| P11-T05 | Web goals and roadmap | ✅ |
| P11-T06 | Mobile profile and metrics | ✅ |
| P11-T07 | Tests | ✅ |

### P12 — Competitions and result extraction
| Task | Title | Status |
| --- | --- | --- |
| P12-T01 | Calendar and proposals | ✅ |
| P12-T02 | Results, evidence, verification (single and bulk) | ✅ |
| P12-T03 | Bouts and Glicko-2 ratings | ✅ |
| P12-T04 | Cross-event normalisation | ✅ |
| P12-T05 | AI result-sheet extraction, matching, reviewer confirmation | ✅ |
| P12-T06 | Web competition screens | ✅ |
| P12-T07 | Mobile result entry | ✅ |
| P12-T08 | Tests | ✅ |

### P13 — Alerts, cases, interventions, notifications
| Task | Title | Status |
| --- | --- | --- |
| P13-T01 | Nine alert types from config rules | ✅ |
| P13-T02 | Routing, deadlines, one open case, snooze | ✅ |
| P13-T03 | Case state machine, interventions, outcomes | ✅ |
| P13-T04 | Escalation job | ✅ |
| P13-T05 | Notifications: in-app, push, SMS, WhatsApp, quiet hours, digests, preferences | ✅ |
| P13-T06 | Usefulness ratings, precision, threshold simulation | ✅ |
| P13-T07 | Web alerts inbox and case panel | ✅ |
| P13-T08 | Mobile alerts inbox and actions | ✅ |
| P13-T09 | Tests | ✅ |

### P14 — Talent pipeline, selection and trials
| Task | Title | Status |
| --- | --- | --- |
| P14-T01 | Talent signals, uncertainty, flags | ✅ |
| P14-T02 | Watchlist and evidence view | ✅ |
| P14-T03 | Nominations, review actions, escalation | ✅ |
| P14-T04 | Selection events, expiring panels, masked comparison, decisions | ✅ |
| P14-T05 | Trials, merit lists, retention purge | ✅ |
| P14-T06 | Pool make-up fairness panel | ✅ |
| P14-T07 | Bilingual evidence-pack PDF | ✅ |
| P14-T08 | Web and mobile talent UI | ✅ |
| P14-T09 | Tests | ✅ |

### P15 — Coach development and coach dashboard
| Task | Title | Status |
| --- | --- | --- |
| P15-T01 | Coach profile aggregate | ✅ |
| P15-T02 | Descriptive summary with 80% interval | ✅ |
| P15-T03 | Context-adjusted Coach Development Index | ✅ |
| P15-T04 | Context notes, plans, requests, feedback survey | ✅ |
| P15-T05 | Funnel data and anonymous self-position | ✅ |
| P15-T06 | Web coach dashboard, profile, review, search | ✅ |
| P15-T07 | Mobile own review | ✅ |
| P15-T08 | Tests including visibility rules | ✅ |

### P16 — Gamification for athletes and coaches
| Task | Title | Status |
| --- | --- | --- |
| P16-T01 | Badge and milestone rule engine | ✅ |
| P16-T02 | Personal records, levels, streaks | ✅ |
| P16-T03 | Leaderboards with category filters and fairness safeguards | ✅ |
| P16-T04 | Record and benchmark distance insights | ✅ |
| P16-T05 | Coach achievements, milestones, badges, leaderboard | ✅ |
| P16-T06 | Web gamification hub | ✅ |
| P16-T07 | Mobile gamification | ✅ |
| P16-T08 | Tests | ✅ |

### P17 — Dashboards, reports, facilities, data quality
| Task | Title | Status |
| --- | --- | --- |
| P17-T01 | Aggregation API | ✅ |
| P17-T02 | Institution dashboard | ✅ |
| P17-T03 | District and state dashboards | ✅ |
| P17-T04 | Facility monitoring | ✅ |
| P17-T05 | Data-quality workbench | ✅ |
| P17-T06 | Reports, schedules, PDF | ✅ |
| P17-T07 | Watermarked, audited exports | ✅ |
| P17-T08 | Saved views | ✅ |
| P17-T09 | Mobile summaries | ✅ |
| P17-T10 | Tests | ✅ |

### P18 — AI narratives and video analysis
| Task | Title | Status |
| --- | --- | --- |
| P18-T01 | LLM adapter, pseudonymisation, grounding, fallback | ✅ |
| P18-T02 | Athlete summaries with approval | ✅ |
| P18-T03 | Report narratives | ✅ |
| P18-T04 | Video jump height | ✅ |
| P18-T05 | Repetition counting | ✅ |
| P18-T06 | Sprint timing | ✅ |
| P18-T07 | Video assets, consent, retention, access log, review tool | ✅ |
| P18-T08 | Mobile capture path | ✅ |
| P18-T08 follow-up | Live on-device rep tracking and publication on Stop | ✅ |
| P18-T09 | Tests | ✅ |

Live push-up and curl-up capture passed 46 focused tests, including ordinary Stop requests, duplicate submissions, offline retries and interrupted tracking. The Android camera module packaged successfully, both mobile JavaScript bundles exported, and workspace type checks and lint passed. Native iOS compilation and field accuracy testing remain open.

### P19 — Athlete/guardian portal, privacy and administration
| Task | Title | Status |
| --- | --- | --- |
| P19-T01 | Athlete portal | ✅ |
| P19-T02 | Guardian portal | ✅ |
| P19-T03 | Consent registry and data-principal requests | ✅ |
| P19-T04 | Grievances | ✅ |
| P19-T05 | Admin console: users, positions, master data, config, flags | ✅ |
| P19-T06 | Audit viewer and integrity | ✅ |
| P19-T07 | Full export and demo reset | ✅ |
| P19-T08 | Mobile portal | ✅ |
| P19-T09 | Tests | ✅ |

### P20 — Hardening, regression and final report
| Task | Title | Status |
| --- | --- | --- |
| P20-T01 | Playwright demo-story E2E | ✅ |
| P20-T02 | Responsive tests | ✅ |
| P20-T03 | Accessibility checks | ✅ |
| P20-T04 | Performance checks | ✅ |
| P20-T05 | Security sweep | ✅ |
| P20-T06 | Offline and sync regression | ✅ |
| P20-T07 | Demo tour and presenter mode | ✅ |
| P20-T08 | README, API and deployment docs | ✅ |
| P20-T09 | Final implementation report | ✅ |

### P21 — PRD gap closure
| Task | Title | Status |
| --- | --- | --- |
| P21-T01 | Daily audit-chain integrity check | ✅ |
| P21-T02 | Production messaging adapters (SMS, WhatsApp, email) | ✅ |
| P21-T03 | Per-athlete effort (pass-around) | ✅ |
| P21-T04 | Historical results import | ✅ |
| P21-T05 | Restore a full export into a clean instance | ✅ |
| P21-T06 | Web idle sign-out and home clean-up | ✅ |
| P21-T07 | Profile corrections approved by the institution head | ✅ |
| P21-T08 | Guardian monthly summary by WhatsApp or SMS | ✅ |
| P21-T09 | What works: intervention outcomes | ✅ |
| P21-T10 | Side-by-side video comparison | ✅ |
| P21-T11 | Regression, docs and progress | ✅ |

### P22 — AI Selection Stress Test

| Task | Title | Status |
| --- | --- | --- |
| P22-T01 | Contracts and validated settings | ✅ |
| P22-T02 | Event and panel authorization | ✅ |
| P22-T03 | Database migrations and legacy scope handling | 🟦 |
| P22-T04 | Evidence projections and snapshots | 🟦 |
| P22-T05 | Approved rubrics | ✅ |
| P22-T06 | Deterministic challenge engine | ✅ |
| P22-T07 | Sensitivity scenarios | 🟦 |
| P22-T08 | Grounded AI writer and fallback | ✅ |
| P22-T09 | Criteria extraction and confirmation | ⬜ |
| P22-T10 | Durable worker, API and client | 🟦 |
| P22-T11 | Responses and finalization | 🟦 |
| P22-T12 | Responsive bilingual UI | ✅ |
| P22-T13 | Masked export and retention | 🟦 |
| P22-T14 | Demo and evaluation | 🟦 |
| P22-T15 | Regression and performance | 🟦 |
| P22-T16 | Pilot and documentation | 🟦 |

### P23 — Competition planning pilot

| Task | Title | Status |
| --- | --- | --- |
| P23-T01 | Position-scoped planning access, immutable revisions and evidence replay | ✅ |
| P23-T02 | Comparable verified results, assessment context and scoped coverage | ✅ |
| P23-T03 | Capacity-constrained camps, alternative scenarios and bilingual queries | ✅ |
| P23-T04 | Independent review, verified milestones and governed PDF | ✅ |
| P23-T05 | Browser demonstration, regression and operational checks | ✅ |
| P23-T06 | PostgreSQL concurrency validation and Directorate field acceptance | ⬜ |

### P24 — Conversational competition roadmaps

| Task | Title | Status |
| --- | --- | --- |
| P24-T01 | Roadmap specification and conversation workflow | ✅ |
| P24-T02 | Scoped evidence, target allocation and coach assignments | ✅ |
| P24-T03 | Bilingual chat, provisional competitions and working PDF | ✅ |
| P24-T04 | Regression and browser validation | ✅ |

### P25 — Match analysis from one fixed camera

| Task | Title | Status |
| --- | --- | --- |
| P25-T01 | Court mapping and camera recovery | ✅ |
| P25-T02 | Player tracking, linking, movement and heatmaps | ✅ |
| P25-T03 | Ball and shuttle flights, events, shots and rallies | ✅ |
| P25-T04 | Data model, migration and reference configuration | ✅ |
| P25-T05 | Match analysis API with consent, scope, confirmation and purge | ✅ |
| P25-T06 | Match findings and Meta coaching insights (English and Hindi) | ✅ |
| P25-T07 | Browser detection pipeline | ✅ |
| P25-T08 | Web workflow: court marking, player labels, results and insights | ✅ |
| P25-T09 | Tests, checks and documentation | 🟦 |

P25 is local and uncommitted, awaiting review. Focused suites pass: core match 30, web match 11, API match 9,
i18n and scripts 11. All workspace type checks, repo ESLint and Prettier on the touched files pass. The
first full run of the working tree had 941 passed / 2 failed. That run predates the final display fixes.
Seven files failed in it: the progress counter, fixed after this phase was added; four API suites whose
setup hooks timed out while a type check ran alongside, which pass on their own (53/53); and the landing
tests, which pass with Vite's parent-folder PostCSS lookup disabled (16/16). On this machine Vite finds a
stray `postcss.config.cjs` above the repository. The final full rerun was stopped by low system memory and
is still owed, so T09 stays in progress. A browser check on a throwaway demo database covered desktop,
phone, dark and Hindi, and the fixes it prompted are in. One live Meta call wrote pseudonymised coaching
notes. Details: `implementation/PHASE_25.md`.

### P29 — Wearable intelligence pilot

| Task | Title | Status |
| --- | --- | --- |
| P29-T01 | Consent, ingestion, athlete and coach analysis, and software regression | ✅ |
| P29-T02 | Field validation with an adult athlete, physical tracker and live provider account | ⬜ |
| P29-T03 | Athlete-profile tracker histories, personal comparisons and sharing enforcement | ✅ |

### P30 — Custom camera drills, coach handovers and demonstration readiness

| Task | Title | Status |
| --- | --- | --- |
| P30-T01 | Implementation plan and storage migration | ✅ |
| P30-T02 | Custom drill builder, recording, scoring and replay | ✅ |
| P30-T03 | Scoped coach handovers and evidence questions | ✅ |
| P30-T04 | Page highlights and plain-language presentation | ✅ |
| P30-T05 | Rehearsal workspace, browser journeys and regression | ✅ |
| P30-T06 | Learn a reusable exercise from a coach video and check a separate athlete video | 🟦 In progress |
