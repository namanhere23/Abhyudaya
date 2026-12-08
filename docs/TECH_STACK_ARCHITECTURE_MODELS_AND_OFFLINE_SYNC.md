# Abhyudaya: tech stack, architecture, models and offline sync

Reviewed on **08-12-2026** against the repository through the competition planning pilot. This guide describes the implementation in source code. Where the PRD or older phase notes differ from the code, those differences are called out. Package versions below are declarations in the repository, not a claim about the latest available releases or a running deployment.

## 1. What the project does

Abhyudaya is an athlete and coach performance-monitoring platform for the Uttar Pradesh Sports Directorate. It covers registration, training and attendance, assessments, competitions, athlete progress, talent screening, coach development, alerts, reports, administration, and athlete/guardian access.

There are three applications: a responsive web console, an Expo mobile app, and one shared API. Statistical calculations produce scores and signals; optional AI integrations turn computed facts into narratives and extract result-sheet data. Coaches can record supported activities on mobile without a network and sync later.

## 2. Technology stack

| Layer | Technology used | Purpose |
| --- | --- | --- |
| Language and runtime | TypeScript with strict checking; Node.js >=22 | One language across API, web, mobile and shared domain logic |
| Workspace and tooling | pnpm 10.14.0 workspaces; TypeScript 6; ESLint; Prettier | Shared packages, dependency management, checks and formatting |
| Web application | React 19; Vite 8; React Router 8 | Responsive browser application and navigation |
| Web UI | Tailwind CSS 4; Radix UI; Lucide icons; Noto Sans/Devanagari fonts | Styling, accessible primitives, icons and bilingual typography |
| Web data and tables | TanStack Query, Table and Virtual | API state, tables and large-list rendering |
| Charts | Apache ECharts 6 | Athlete history, dashboards and analytical charts |
| PWA and browser persistence | vite-plugin-pwa/Workbox; IndexedDB through `idb` | Cached app shell and offline write queue |
| Mobile | Expo SDK 58; React Native 0.88; React Navigation 7 | Coach app, tabs, screens and camera workflows |
| Mobile persistence | `expo-sqlite`; `expo-secure-store` | Offline records/outbox; native token and device-secret storage |
| Mobile device services | Expo Camera, Crypto and Localization; NetInfo | Capture/QR, cryptography, language and connectivity events |
| API | Fastify 5; Zod 4; fastify-type-provider-zod | REST endpoints, validation and typed route schemas |
| API documentation | `@fastify/swagger` and Swagger UI | OpenAPI 3.1; interactive `/docs` and JSON `/docs/json` |
| Database | PostgreSQL 16 production target; PGlite for development/tests | Relational data; embedded Postgres without a separate local server |
| Database access | Drizzle ORM; drizzle-kit; `pg` driver | Typed queries and checked-in SQL migrations |
| Authentication | `jose`, signed tokens, OTP and device PIN flows | Web/mobile authentication, sessions and device access |
| Localization | i18next/react-i18next; shared `@khel/i18n` | English and Hindi strings and formatting |
| Generative AI | Anthropic SDK and Meta HTTPS API; configurable Claude and Meta models | Narrative drafting and image/PDF result-sheet extraction, push-up coaching and ranking grounded planning claims |
| Computer vision | `@mediapipe/tasks-vision` 1.3.0; Pose Landmarker Lite | Browser pose estimation from sports videos |
| Reports and interchange | PDFKit, ExcelJS, JSZip, QRCode | PDFs, spreadsheet imports, portable exports and QR cards |
| External delivery | HTTP SMS gateway, WhatsApp Cloud API, Nodemailer/SMTP, Expo Push | Notifications, OTPs and scheduled communication through adapters |
| File storage | Disk-backed production adapter; in-memory test adapter | Evidence photos, sheets and videos |
| Background work | TypeScript scheduler inside the API; database outbox | Analytics recomputation, alerts, escalation, reports and retention |
| Verification | Vitest, Testing Library, Playwright and axe checks | Unit, database, API, UI, offline and browser regression checks |

The implemented backend is Fastify/TypeScript. Django, Celery and PowerSync appear in the original proposal or alternatives, but are not the current runtime stack. Redis is discussed for future multi-instance rate limiting; the current implementation uses process-local state.

Sources: [root manifest](../package.json), [web manifest](../apps/web/package.json), [mobile manifest](../apps/mobile/package.json), [API manifest](../apps/api/package.json), [database manifest](../packages/db/package.json), [stack ADR](adr/0001-stack.md).

## 3. Architecture

### 3.1 One API, shared domain logic

```mermaid
flowchart TD
    W[React web console / PWA] --> C[Shared typed API client]
    M[Expo mobile app] --> C
    M <--> L[SQLite records, outbox and metadata]
    W <--> I[IndexedDB write queue]
    C --> A[Fastify REST API /api/v1]
    A --> P[Authentication, validation, policy and audit]
    P --> S[Domain module services]
    S --> D[Drizzle ORM]
    D --> DB[(PostgreSQL / development PGlite)]
    S --> X[Adapters: Claude, storage and messaging]
    J[In-process scheduler and DB outbox] --> S
    K[Shared core: schemas, analytics and rules] -.-> W
    K -.-> M
    K -.-> S
```

The API is a **modular monolith**: one deployable backend, with domain modules and services rather than independently deployed microservices. Both clients use REST under `/api/v1`. Modules are intended to own their tables and expose service boundaries to other modules.

| Repository area | Responsibility |
| --- | --- |
| `apps/api` | Fastify routes, module services, authorization, adapters and jobs |
| `apps/web` | Role-based console, dashboards, reports, PWA and video review |
| `apps/mobile` | Offline coach workflows, local SQLite, sync and capture |
| `packages/core` | Pure TypeScript validation, IDs, scoring, statistics, rules and video calculations |
| `packages/api-client` | Shared HTTP client, contracts, authentication refresh and sync calls |
| `packages/db` | Schemas, migrations, database factory, reference/demo seeds and restore support |
| `packages/i18n` | Shared English/Hindi translations |
| `e2e` | Browser stories, responsive checks and end-to-end verification |

Major API domains include identity/users, registry, training, assessments, competitions, analytics, alerts/cases, talent, coaching, gamification, dashboards/reports, narratives/video, portal, governance/admin, notifications and sync.

### 3.2 Request and data flow

1. A client sends an authenticated request through the shared API client.
2. Fastify validates inputs with Zod. Central policy checks capability, geographic/institution/squad scope, relationships and consent where required.
3. The owning service applies the domain rules and writes through Drizzle.
4. Audit hooks/services record writes and sensitive views. The audit log is hash-chained.
5. Relevant changes enter the server outbox for follow-up analytics or delivery. The scheduler processes this work and periodic jobs.

Business thresholds, metric weights, alert rules and badge criteria are database configuration, with reference defaults under `packages/db/seeds/reference`. Synthetic people and histories belong to `packages/db/seeds/demo`.

Records use UUIDs; offline-created records use client-generated UUID v7. Human-facing athlete/coach IDs are separate. Mutable synced rows carry versions and server sequence numbers. Measurement corrections append a new record with `supersedesId` rather than overwrite the original measurement.

### 3.3 Deployment and boundaries

The current deployment consists of static web assets, a Node API process, PostgreSQL and persistent file storage. Mobile connects to that same API. Without `DATABASE_URL`, local development uses PGlite.

The scheduler starts inside `apps/api/src/server.ts`. There is no separate worker command in the API package, despite the older stack ADR mentioning one. Jobs, rate limits and some caches are process-local, so multiple API instances need additional coordination.

Sensitive sync fields are allow-listed; minors' contacts and medical notes are excluded from the main sync buckets. Native credentials use Secure Store, but encrypted SQLite/video storage and application-level field encryption are not implemented. `FIELD_ENCRYPTION_KEY` is reserved.

Sources: [API composition](../apps/api/src/app.ts), [server startup](../apps/api/src/server.ts), [scheduler](../apps/api/src/jobs/scheduler.ts), [deployment guide](deployment.md), [final report](../FINAL_REPORT.md).

## 4. AI and ML models: which are used, and for what

### 4.1 Pretrained models integrated into the application

| Model/integration | Configuration | Used for | Execution and fallback |
| --- | --- | --- | --- |
| Claude through the Anthropic API | `ANTHROPIC_MODEL`; default string in code and `.env.example`: `claude-opus-5-5` | Drafting athlete progress summaries and institution/district report narratives in English/Hindi | Server calls the Anthropic API when `ANTHROPIC_API_KEY` is set. Missing/disabled writer, failures or invalid drafts use deterministic bilingual templates |
| Same configurable Claude model, with image/PDF input | Same `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` | Reading photographed/scanned competition result sheets into structured athlete rows | Server sends images/PDFs and validates structured output. CSV/text always use a deterministic parser. Without AI, photos/PDFs require CSV conversion or manual entry |
| MediaPipe Pose Landmarker Lite, float16 model asset v1, using the 33-landmark BlazePose layout | DB setting `video.pose_model`: model URL, WASM URL and version; seeded version `mediapipe-pose-lite-1` | Extracting body landmarks for jump measurement, repetition counting and sprint timing | Runs frame by frame in the browser, using the GPU delegate. Shared TypeScript processes the landmarks; mobile currently captures video but does not run pose inference |
| Meta Muse Spark | `META_COACHING_MODEL` defaults to `muse-spark-1.3` | Push-up coaching feedback based on measured repetitions and the available prior set | The API validates structured coaching output. Video measurements are computed independently. |
| Meta session entry | `META_TRANSCRIPTION_MODEL` defaults to `muse-spark-1.2`. Drafting uses `META_COACHING_MODEL`. | Transcribes a web coach's recording and extracts session fields from the reviewed text | The API validates the draft and resolves athlete names locally. The coach reviews the form before saving. |
| Meta competition planning | `META_STRATEGY_MODEL` overrides the coaching model for planning. `META_STRATEGY_ENABLED` controls these calls. | Prioritizes a fixed set of evidence-backed claims for a requested focus | Only claim codes and focus leave the server. The API checks exact coverage and uses local bilingual claims on failure. Shared TypeScript computes ceilings, signed gaps and camp allocation. |

The Claude identifier above is the repository's configured default, not evidence that a particular deployment successfully invoked that model. One environment setting selects the model for both Claude adapters. Both adapters also request the provider's default server-side fallback; the repository does not name the model that provider fallback may use.

Sources: [environment schema](../apps/api/src/env.ts), [example environment](../.env.example), [narrative adapter](../apps/api/src/adapters/llm/claude.ts), [sheet extractor](../apps/api/src/adapters/sheet-extractor.ts), [pose runner](../apps/web/src/features/video/pose-runner.ts), [reference configuration](../packages/db/seeds/reference/config.json).

### 4.2 Narrative safeguards and review

Narratives follow this pipeline:

```text
Computed facts -> pseudonymised identifiers -> Claude draft
              -> restore tokens -> length/token/numeric checks
              -> saved draft -> reviewer edits/approval -> athlete/guardian view
```

The narrative service sends pseudonymised facts, checks that returned numbers are supported by the facts, rejects unresolved tokens and enforces word limits. Failures produce a template draft with a stored reason. Athletes and guardians receive approved narratives only. The LLM describes computed results; it does not compute percentiles or decide talent selection.

Result-sheet extraction is a separate path: the original image/PDF is sent to the extractor and can contain names and other identifiers. The narrative pseudonymisation step does **not** apply to this image/document input. Extracted rows remain suggestions until reviewed and confirmed.

Sources: [narrative service](../apps/api/src/modules/narratives/service.ts), [shared narrative checks](../packages/core/src/narrative), [sheet extractor](../apps/api/src/adapters/sheet-extractor.ts).

### 4.3 How the pose model becomes a measurement

The pose model supplies landmarks; the following measurements come from deterministic code in `packages/core/src/video`:

| Feature | Calculation after pose estimation | Final step |
| --- | --- | --- |
| Jump height | Foot-height signal detects take-off/landing; flight time gives `h = g * t² / 8` | Reviewer adjusts/confirms frames and measurement |
| Repetition count | Joint angles and configured thresholds feed a hysteresis state machine | Reviewer confirms count; partial/invalid reps can be flagged |
| Sprint timing | Hip-position crossings of calibrated start/finish lines, with interpolation | Reviewer checks calibration and confirms timing |

The browser sends the per-frame signal to the server. The server recalculates the measurement with the shared core function and confirmation creates an assessment result. Pose estimation itself is not rerun on the server.

Model/WASM assets load from configurable URLs, public CDNs by default. An installation requiring disconnected video analysis must make those assets available locally. There is no native mobile pose runner in the current app. Real-world accuracy still needs device/pilot validation; repository tests use synthetic signals and fake pose runners.

Sources: [pose-to-signal conversion](../packages/core/src/video/pose.ts), [measurement functions](../packages/core/src/video/measure.ts), [video service](../apps/api/src/modules/video/service.ts), [P18 delivery notes](../implementation/PHASE_18.md).

### 4.4 Voice entry: actual implementation

With a server-side Meta key, web coaches can record up to 30 seconds per clip. The API sends mono WAV audio to the configured transcription model (default `muse-spark-1.2`). Coaches can edit the transcript or type it directly. On-device dictation uses a pinned multilingual Whisper Tiny model in a WebAssembly worker and keeps the audio on the device. Browser speech recognition is also available.

**Fill the form** sends the reviewed text and training vocabulary to the configured Meta coaching model (default `muse-spark-1.3`). The API checks the returned evidence against the transcript, validates codes, then matches spoken names against the squad locally. The form identifies when the shared rules supplied the draft after a provider failure. If the API is unreachable, the web can run those rules with the vocabulary already loaded. Mobile uses the shared rules. The coach reviews the fields and saves the session separately.

Sources: [web voice panel](../apps/web/src/features/training/VoicePanel.tsx), [API voice service](../apps/api/src/modules/training/voice.ts), [shared parser](../packages/core/src/training/voice-parser.ts), [mobile session screen](../apps/mobile/src/screens/RecordSessionScreen.tsx).

### 4.5 Statistical models and rule engines

These methods are also central to the product, but are distinct from pretrained neural models. They run as shared TypeScript functions; some parameters/models are fitted from recorded data.

| Method | Used for | Implementation |
| --- | --- | --- |
| LMS / Box-Cox norms | Age/sex-referenced z-scores and percentiles; fitting versioned norm tables | `analytics/lms.ts`, `assessment/norms.ts` |
| Weighted percentile aggregation | Speed, strength/power, endurance and agility/mobility scores, with coverage checks | `analytics/metrics.ts` |
| Conditional progress and Reliable Change Index | Progress between assessments, allowing for baseline and measurement error | `analytics/progress.ts` |
| Mirwald / Moore regression equations | Estimated maturity offset and early/on-time/late development context | `analytics/maturity.ts` |
| Empirical-Bayes mixed-effects model | Context-adjusted Coach Development Index; coach/institution effects with partial pooling and EM variance estimation | `analytics/coach-index.ts` |
| Weighted talent signal with seeded bootstrap | Combines maturity-adjusted performance, progress and verified competition results; reports uncertainty and cohort flags | `analytics/talent.ts` |
| Glicko-2 | Competition ratings and rating uncertainty from bouts | `competition/glicko2.ts` |
| Chi-square digit preference and pattern checks | Flags rounding, repeated results and implausible improvement for data-quality review | `analytics/quality.ts` |
| Configured rules | Progress status, alerts, cases, badges, streaks and leaderboards | `analytics/status.ts`, `alerts`, `gamification` |

Paths in this table are relative to [packages/core/src](../packages/core/src). Norms can be fitted from available measurements; demo-derived norms are labelled synthetic and small-sample norms provisional. Talent signals support screening and human review rather than automatic selection.

The application uses pretrained models for the Claude, MediaPipe and on-device Whisper integrations described above. The repository has no custom deep-learning training pipeline.

Sources: [methodology](methodology.md), [norm selection/fitting job](../apps/api/src/jobs/analytics/norms.ts), [shared analytics](../packages/core/src/analytics), [competition rating](../packages/core/src/competition/glicko2.ts).

## 5. How offline sync works

Competition planning runs on the API. A device's locally captured measurement can contribute after it synchronizes, satisfies verification and matches the planner's comparison rules. The web workspace reads the authorized server evidence when an officer analyzes or refreshes a revision. [Planning pilot](strategy-pilot.md)

### 5.1 Mobile local storage

The mobile app uses a custom push/pull protocol on the same Fastify API. It does not use PowerSync or a second sync server.

SQLite has three main tables:

| Table | Contents |
| --- | --- |
| `records` | Scoped entity rows as JSON, keyed by entity and ID, plus server version/sequence; indexed for common lookups |
| `outbox` | Ordered unsent changes: client ID, entity, record ID, payload, base version, device time, state and error details |
| `meta` | Pull cursor, last-sync time, cached reference pack/ETag and feature-specific cached data |

The main push contract supports `training_session`, `attendance`, `result` and `competition_result`. Pull buckets cover institutions, squads, squad-coach links, coach names, athletes, enrolments, training sessions, attendance, assessment events/results, progress statuses, metric scores, goals and competition results. Other features can have separate caches/queues; they are not automatically part of the main sync protocol.

First sign-in and initial data download need a network. Later, cached credentials/PIN and downloaded data support local work. Reference data includes test protocols, batteries, norms, reason codes, device settings, metric definitions and competition/event lookups. It is fetched separately through `/sync/reference` and refreshed with ETags.

Sources: [SQLite schema](../apps/mobile/src/offline/schema.ts), [store](../apps/mobile/src/offline/store.ts), [sync contracts](../packages/core/src/schemas/sync.ts), [reference endpoint](../apps/api/src/modules/sync/routes.ts).

### 5.2 Write locally, push, then pull

```mermaid
sequenceDiagram
    participant C as Coach
    participant L as Mobile SQLite
    participant E as Sync engine
    participant A as Shared API
    participant D as Server database
    C->>L: Save supported record
    Note over L: One transaction updates local row and adds outbox item
    L-->>C: Display immediately with pending state
    E->>L: Read pending writes in order
    E->>A: Signed POST /api/v1/sync/push
    A->>D: Validate and apply each record; save accepted receipt
    A-->>E: accepted / conflict / rejected per record
    E->>L: Apply outcomes
    E->>A: GET /api/v1/sync/pull?cursor=...
    A-->>E: Scoped changes, deletions, cursor and hasMore
    E->>L: Apply page and cursor in one transaction
    Note over E,L: Repeat pull pages until caught up
```

1. **Local save:** the store changes the local row and inserts an outbox item atomically. Each operation gets a UUID `clientId`; the record's own ID remains stable. The UI updates without waiting for the server.
2. **Push:** the engine sends ordered batches. The body is `{ batch: [...] }`; a record includes `clientId`, `entity`, `op: "upsert"`, `payload`, optional `baseVersion` and `deviceTime`. The authenticated session identifies the user/device.
3. **Server processing:** registered mobile devices sign the canonical body with HMAC-SHA256 in `x-khel-signature`. The API checks the signature timestamp and active device, then applies each record through the normal training/assessment/competition services in its own transaction. Capability, scope, consent and validation rules still apply.
4. **Safe retry:** accepted operations and their receipts are committed together. Repeating an accepted `clientId` returns its stored response with `replay: true`, avoiding duplicate writes after a lost response. Rejected operations do not receive accepted receipts, so they can be corrected/retried.
5. **Outcomes:** accepted items leave the outbox. Rejections remain with reasons/field errors. Version conflicts include the server row, which replaces the local copy, and remain visible as conflict notices.
6. **Pull:** the engine requests changes after the cursor. The API filters allow-listed rows to the user's scope and returns globally ordered `server_seq` changes, including delete tombstones, a cursor and `hasMore`.
7. **Resume:** a page and its cursor are stored in one SQLite transaction. A crash resumes from the last committed page. Local rows with pending/rejected edits are protected from pulled upserts; delete tombstones remove local rows.

Database triggers assign `server_seq`. An advisory lock held through commit makes sequence order match commit order, so advancing a cursor does not skip a transaction that committed late. These pulls describe current changed rows rather than a complete history of every intermediate edit.

Sources: [mobile engine](../apps/mobile/src/sync/engine.ts), [server sync service](../apps/api/src/modules/sync/service.ts), [signature verification](../apps/api/src/modules/sync/routes.ts), [sequence triggers](../packages/db/src/migrate.ts).

### 5.3 Conflicts, scope changes and retry timing

| Situation | Behavior |
| --- | --- |
| Assessment or competition measurement correction | Append a new row referring to the old row; preserve measurement history |
| Two attendance changes for the same session/athlete | Last writer wins in **server arrival order**; replaced state is audited |
| Stale training-session version | Server wins; return current row and show a conflict notice |
| Invalid, unauthorized or consent-blocked write | Reject that record with a reason; other records can still succeed |
| Role/scope, athlete membership or sync bucket shape changes | Cursor fingerprint mismatch returns `reset: true`; clear downloaded rows except pending/rejected local work and download the current scope again |
| Network failure or lost response | Keep unsent work; retry with the same operation IDs |

Sync is triggered on startup/unlock into the ready state, reconnect, app foreground, local write, manual action and a configurable interval while open. The reference default interval is 15 minutes. Retry starts with a 5-second base, doubles up to the configured cap, and uses equal jitter: a random delay between half the capped delay and that capped delay. Concurrent engine calls share one running sync.

This is foreground/app-open scheduling. WorkManager/BGTaskScheduler background sync while the app is closed is not implemented. Scope changes and server-side consent withdrawal become visible on the next successful contact; the disconnected device cannot immediately learn them. Server validation can reject changes recorded against stale local information.

Reauthentication preserves local work; explicit sign-out wipes the store. Switching to a different user also wipes the previous user's local store.

Sources: [scheduler](../apps/mobile/src/sync/scheduler.ts), [backoff](../apps/mobile/src/sync/backoff.ts), [app context](../apps/mobile/src/state/AppContext.tsx), [scope buckets](../apps/api/src/modules/sync/buckets.ts), [offline ADR](adr/0002-offline-sync.md).

### 5.4 Offline calculations

The downloaded norms, tests and settings let supported assessment workflows validate inputs and calculate immediate feedback locally using `@khel/core`. The API uses those same functions when processing results. Identical inputs and rule/norm versions produce matching calculations; a stale device may initially show a different result until reference data refreshes.

Cached metric scores, statuses and goals can be displayed offline. Server-wide analytics, coach-model fitting, talent runs and scheduled reporting remain server jobs. Claude calls need network access and server credentials.

### 5.5 Web PWA offline behavior

The web console has a narrower mechanism:

* Workbox caches the application shell and assets. Its service worker deliberately does not cache API responses.
* The training session form catches network failures and stores the session/attendance request in an IndexedDB queue with an idempotency key.
* The queue replays ordinary API requests in insertion order when connectivity returns. A network failure stops replay; server refusals move to a failed queue for review.
* The current web queue does **not** call `/sync/push` or maintain the mobile SQLite/pull replica. Older ADR/phase notes describing one shared push endpoint are ahead of the implementation.
* The queue sends an idempotency header, but the generic server replay hook handles **POST only**. The training-session save is a **PUT** to a stable session ID, with its own service/version behavior. It does not receive the mobile receipt guarantee from that header.

Therefore, a cached web shell does not make every page or API workflow available offline. Data already needed by the form must be loaded, and queue support is wired into specific workflows.

Sources: [PWA configuration](../apps/web/vite.config.ts), [web queue](../apps/web/src/lib/offline-queue.ts), [reconnect hook](../apps/web/src/lib/online.ts), [session save](../apps/web/src/features/training/SessionForm.tsx), [server replay hook](../apps/api/src/plugins/request-hooks.ts).

### 5.6 Mobile video is a separate offline path

Mobile video capture caches setup and stores pending capture metadata/local file URIs in `meta`. Capture registration is retried when the capture workflow opens again; it is not one of the four main sync write entities. Registering metadata does not by itself upload video bytes or run pose estimation. Files remain in the phone cache, and web review performs measurement. Native encrypted video storage and automatic device-retention deletion remain unfinished.

Source: [mobile capture queue](../apps/mobile/src/screens/video/capture.ts), [P18 delivery and limitations](../implementation/PHASE_18.md).

## 6. Implementation evidence and remaining validation

The progress log records **814 tests passed / 0 failed** for the P21 full suite on 08-12-2026, with clean typechecking and linting. Those are previously recorded results, not tests rerun for this document.

The repository still records gaps: production PostgreSQL-path validation, real-phone/native testing, field validation of norms/video accuracy, encrypted phone storage, field-level encryption, multi-instance job coordination and moving the web refresh token out of localStorage. “All phases complete” in the task log does not mean these deployment/pilot items are resolved.

Sources: [implementation progress](../IMPLEMENTATION_PROGRESS.md), [final report](../FINAL_REPORT.md), [deployment guide](deployment.md).
