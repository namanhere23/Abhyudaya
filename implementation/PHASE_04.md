# Phase 04 — API platform: auth, RBAC, audit, OpenAPI, client

**Priority:** P0 · **Depends on:** P03 · **Unblocks:** P05, P06, all feature modules
**Owned paths:** `apps/api/src/{app.ts,server.ts,env.ts,plugins,policy,adapters,lib}/**`,
`apps/api/src/modules/{auth,users,config}/**`, `packages/api-client/**`

## Objective and scope
Stand up the single REST backend used by web and mobile with secure sign-in, the central authorisation
policy (PRD §20), tamper-evident audit logging (FR-ADM-03), consistent errors and an OpenAPI 3.1 contract.

## Features implemented
* `buildApp({ db, env, adapters })` Fastify factory; `/api/v1` prefix; `/health`; `/docs` Swagger UI.
* Errors as RFC 9457 problem details with `errorId`; Zod validation errors mapped to field errors.
* Auth: `POST /auth/otp/request`, `POST /auth/otp/verify` (coaches, athletes, guardians), `POST
  /auth/login` password + OTP for officials, `POST /auth/refresh` (rotating refresh tokens with reuse
  detection), `POST /auth/logout`, device registration + PIN set/verify, `GET /me`.
  OTP delivery goes through the SMS adapter (console adapter in dev shows the code in logs and, in demo
  mode only, in the response).
* Users and positions: position-based accounts ("District Sports Officer, Barabanki"), scope node, roles;
  demo persona switch endpoint enabled only when `DEMO_MODE=true`.
* Policy module: capability grants per role loaded from `capability_grants` (seeded from PRD §20.3);
  `requirePermission(capability)` preHandler; `scopeFilter()` helpers producing SQL conditions for
  institution/district/division/state scope; relationship rules (coach→assigned squads,
  guardian→linked athletes, athlete→self); field masking (medical notes, minors' contacts, coach
  development); break-glass access with reason and 24 h expiry.
* Audit: every mutating request and sensitive read appends an `audit_events` row whose `hash =
  sha256(prev_hash + canonical(event))`; `GET /admin/audit/verify` validates the chain.
* Idempotency keys on POST (stored responses for 24 h), basic ETags on GET entity routes, rate limiting.
* Config service: typed getters over `config_settings` with cache + change log (`config_changes`).
* `@khel/api-client`: fetch-based typed client with token refresh, used by web and mobile.

## Detailed tasks
See IMPLEMENTATION_PLAN P04-T01…T11.

## Files and modules involved
`apps/api/src/plugins/{db,errors,auth,audit,idempotency,openapi}.ts`, `apps/api/src/policy/*.ts`,
`apps/api/src/modules/{auth,users,config}/*`, `packages/api-client/src/*`.

## Expected outcomes
A running API with authenticated, authorised, audited endpoints and a published OpenAPI document.

## Tests
* **API:** OTP request/verify happy path, wrong code, expiry, attempt limit; password+OTP; refresh rotation
  and reuse detection revokes the family; logout.
* **Authorization:** table-driven test over every role × capability from the seeded matrix; scope filter
  tests (district officer cannot read another district's athlete → 404/403); coach relationship; field
  masking for medical notes; break-glass expiry.
* **Audit:** chain verifies; tampering with one row is detected.
* **Contract:** every registered route appears in `/docs/json`; schemas validate sample responses.
* **Client:** api-client refreshes once on 401 and retries.

## Acceptance criteria
* No route without a declared permission (enforced by a startup check test).
* Problem-details shape on every error.

## Completion checklist
- [ ] T01 app factory  - [ ] T02 errors  - [ ] T03 auth  - [ ] T04 users/positions
- [ ] T05 policy  - [ ] T06 audit  - [ ] T07 OpenAPI  - [ ] T08 idempotency/ETag/rate limit
- [ ] T09 config service  - [ ] T10 api-client  - [ ] T11 tests green

## Known issues and next steps
* Government SSO (FR-INT-03) is represented by an OIDC adapter interface; a real IdP needs department
  credentials **[C]**. Next: P05 web shell and P06 mobile shell in parallel.
