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

## Completion checklist
- [ ] T01 scaffold/navigation  - [ ] T02 theme  - [ ] T03 auth  - [ ] T04 SQLite repos
- [ ] T05 sync engine  - [ ] T06 API sync module  - [ ] T07 banner/i18n  - [ ] T08 tests green

## Known issues and next steps
* Native high-frame-rate capture and WorkManager background sync need a dev build (not Expo Go); the
  JS fallback syncs on foreground. Device-key signing of pushes is implemented with an HMAC device secret.
