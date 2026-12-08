# Phase 06 — Mobile shell and offline sync

**Priority:** P0 · **Depends on:** P04 · **Parallel with:** P05
**Owned paths:** `apps/mobile/**`, `apps/api/src/modules/sync/**`

## Objective and scope
Deliver the offline-first Expo app foundation and the sync protocol that lets coaches work without a
network (PRD §10.1, §19.4). The app uses the **same API** and the same `@khel/core`, `@khel/api-client`
and `@khel/i18n` packages as the web console.

## Features implemented
* Expo (React Native, TypeScript) app with bottom tabs **Today · Alerts · Athletes · Tests · More**, stack
  navigation per tab, role-aware "More" menu (competitions, talent, coach review, gamification, reports,
  portal, settings).
* Theme from Khel UI tokens; 48 dp targets; outdoor high-contrast mode; Hindi/English toggle.
* Auth: phone + OTP on first use, app PIN afterwards, tokens in `expo-secure-store`, auto-lock after 15 min.
* Local store: `expo-sqlite` tables mirroring the user's scoped subset (squads, athletes, tests, norms,
  metric configs, sessions, attendance, results, alerts) plus `outbox`.
* Sync engine (pure TS, platform-agnostic, in `apps/mobile/src/sync/engine.ts`):
  - every local write → outbox entry with client UUID, entity, op, payload, version;
  - push: batches to `POST /api/v1/sync/push`; per-record `accepted | conflict | rejected`;
  - pull: `GET /api/v1/sync/pull?cursor=` returns changed rows within scope + tombstones, resumable cursor;
  - conflict policy: measurements append-only; attendance last-writer-wins per (session, athlete);
    master data server-wins; rejected records surfaced for the user to fix;
  - exponential back-off with jitter; triggered on reconnect, app foreground and every 15 min.
* API `sync` module: scope buckets computed from the policy module; idempotent push using client UUIDs; all
  writes pass the same module services/validation as normal endpoints; server timestamps authoritative.
* Offline banner ("Offline: 12 changes will sync"), per-record sync badge, last-synced time.

## Detailed tasks
See IMPLEMENTATION_PLAN P06-T01…T08.

## Files and modules involved
`apps/mobile/{app.json,App.tsx}`, `apps/mobile/src/{navigation,screens,components,theme,offline,sync,lib}/`,
`apps/api/src/modules/sync/{routes,service,buckets}.ts`.

## Expected outcomes
A coach can sign in, go offline, record data, and see it sync when back online.

## Tests
* **Unit (sync engine, Vitest with in-memory store + fake transport):** ordering preserved; retry with
  back-off; idempotent re-push; LWW attendance resolution; append-only results never overwritten;
  tombstones delete locally; cursor resume after interruption.
* **API:** push accepts valid batch, rejects invalid rows individually, is idempotent on replay; pull returns
  only in-scope rows (coach of squad A never receives squad B); scope change purges.
* **Offline E2E (P20):** web PWA offline queue + mobile engine simulated offline/online cycles.

## Acceptance criteria
* Replaying the same push batch twice creates no duplicates.
* A coach's device never receives out-of-scope rows (tested).

## Delivered (2026-12-06)
* **API `sync` module** (`GET /sync/pull`, `POST /sync/push`, `GET /sync/reference`): pulls are ordered by a
  global `server_seq` stamped in commit order, with an opaque cursor carrying a scope fingerprint. A changed
  scope returns `reset: true`. Pushes run one transaction per record through the training and assessment
  services. Replays are answered from `sync_receipts`. Device pushes carry an HMAC signature over the canonical
  body (`x-khel-signature`); the secret is derived per device and returned once at sign-in.
* **Mobile app** (`apps/mobile`, Expo SDK 58): OTP sign-in, a local PBKDF2 app PIN with an attempt limit and
  auto-lock from config, and tabs Today, Alerts, Athletes, Tests and More. Session and attendance recording
  works fully offline. The app has a sync banner, per-record sync badges and a sync details screen to retry,
  discard or dismiss. It is bilingual, has an outdoor high-contrast mode and theme tokens parity-tested
  against the web console.
* **Offline store and engine:** a generic `records` table plus `outbox` and `meta`. Pushes are ordered and
  batched; pulls are resumable by whole page; a scope reset keeps unsent changes. Attendance is
  last-writer-wins, results are append-only and sessions are server-wins on conflict. Retries use exponential
  backoff with equal jitter, triggered on start, reconnect, foreground, write and interval.
* **Browser check (Expo web build, real API on demo data):** sign in as a coach, create a PIN, go offline and
  record a 75-minute RPE 6 session with 18 marks (banner "Offline: 19 changes will sync"). Reconnect: the
  server holds 1 session with load 450 and 18 marks, 1 absent. Hindi switch, reload, unlock (wrong PIN shows
  the attempts left). No horizontal overflow at 390 px.

## Differences from the plan
* The local store keeps one generic `records` table with JSON expression indexes instead of one table per
  entity. Adding a bucket on the server needs no device migration.
* The test library arrives in the reference pack (`/sync/reference`, ETag-revalidated), not as pulled rows.
  Norms, metric configs and alerts are not on the device yet: their modules land in P10 (analytics) and P13
  (alerts). Injury and wellness buckets come with P08.
* The More menu lists role-gated modules as "opens in a later release" until their phases ship.

## Completion checklist
- [x] T01 scaffold/navigation  - [x] T02 theme  - [x] T03 auth  - [x] T04 SQLite repos
- [x] T05 sync engine  - [x] T06 API sync module  - [x] T07 banner/i18n  - [x] T08 tests green
- [x] PIN layout follow-up (2026-12-08). Setup, confirmation and unlock respect the device insets and share a three-column keypad. Verified English and Hindi in the Expo web build at 320 and 390 px, including deletion, mismatch, offline unlock and SMS sign-in recovery. Android bundle export passed.

## Known issues and next steps
* Background sync (WorkManager / BGTaskScheduler) and native high-frame-rate capture need a dev build, not
  Expo Go. Until then the app syncs on start, reconnect, foreground, after each write and on a timer while open.
* Screens have no unit tests (no React Native test renderer in the workspace). Store, engine, scheduler, PIN,
  formatting and theme parity are unit-tested, and the screens were checked in the Expo web build. Native
  device E2E is planned for P20.
* The web console's PWA offline queue still posts to the ordinary endpoints. Moving it to `/sync/push` is
  scheduled with the P20 offline E2E.
* Attendance last-writer-wins uses server arrival order, not device time. The replaced mark stays in the
  audit trail.
* The sync trigger serialises writes to synced tables on one advisory lock so sequence order equals commit
  order. This is fine at the PRD's volumes; revisit with logical replication if write rates grow.
* Theme tokens are duplicated between web CSS and mobile TS, guarded by a parity test.
* Before the first reference pack arrives, the app uses built-in fallbacks for sync interval and lock time.
* The web build of the app keeps keys in localStorage. It exists for developer checks only; field users on
  the web use the web console.
