# ADR-0002 — Offline sync protocol

* **Status:** Accepted (2026-12-06)
* **Context:** PRD §19.4 proposes PowerSync (logical replication + separate service). PGlite and a
  single-service deployment cannot provide logical replication; the rules in §19.4 are what matter.
* **Decision:** A small, explicit protocol on the one API:
  * **Pull** `GET /api/v1/sync/pull?cursor=<opaque>&limit=` returns rows changed since the cursor for the
    user's scope buckets (institution / squad / role), including soft-delete tombstones, ordered by a
    server-assigned monotonic `server_seq`. Reference packs (tests, norms, metric configs, badges) are part
    of every scope.
  * **Push** `POST /api/v1/sync/push` with `{ deviceId, batch: [{ clientId, entity, op, payload,
    baseVersion }] }`; signed with the device secret (HMAC). Each record returns `accepted | conflict |
    rejected` with a reason. Replays are idempotent on `clientId`.
  * **Conflicts:** measurements append-only (never conflict); attendance last-writer-wins per
    (session, athlete) with both versions audited; master data server-wins; deletes are tombstones.
  * **Clock:** server timestamps are authoritative; device time stored for audit only.
  * Every pushed write goes through the same module services and validation as the REST endpoints.
* **Consequences:** No extra service; easy to test deterministically. The web PWA uses the same push
  endpoint for its IndexedDB queue.
