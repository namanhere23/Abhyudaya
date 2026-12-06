# Khel Pragati API — conventions

One REST API (`apps/api`, Fastify 5) serves both the web console and the mobile app. The live OpenAPI 3.1
document is at `/docs/json` and Swagger UI at `/docs` when the server runs (`pnpm dev`, port 4000).

## Basics
* Base path `/api/v1`. JSON in and out. Dates are ISO 8601 UTC.
* Every route declares a permission (`public`, `authenticated` or a capability such as `athletes.view`).
  The server refuses to start if an `/api/v1` route has none.
* Errors are RFC 9457 problem details (`application/problem+json`):
  `{ type, title, status, detail, errorId, errors?: [{ path, message }] }`. Quote `errorId` to support.
* Records outside the caller's scope answer **404**, not 403, so their existence is not revealed.
* `x-request-id` is returned on every response.

## Sign-in (PRD §20.1)
| Who | Flow |
| --- | --- |
| Coaches, athletes, guardians | `POST /auth/otp/request {phone}` → SMS code → `POST /auth/otp/verify {phone, code, platform}` |
| Officials | `POST /auth/login {login, password}` → if `otpRequired`, `POST /auth/login/otp {challengeId, code}` |
| Demo (DEMO_MODE only) | `GET /auth/demo/personas` → `POST /auth/demo/login {positionId}` |

* Access token: JWT (HS256), lifetime `auth.access_token_minutes` (config). Send `Authorization: Bearer …`.
* Refresh token: opaque, single use, rotating. `POST /auth/refresh {refreshToken}`. Presenting a used
  token revokes the whole session family (theft detection).
* `POST /auth/logout`, `POST /auth/switch-position`, `GET /me` (user, position, capability → rule map).
* Mobile: signing in with `platform: android|ios` registers a device; `PUT /auth/pin` and
  `POST /auth/pin/verify` handle the app-lock PIN; `DELETE /auth/devices/:id` signs a lost phone out.
* The OTP request answers identically for unknown numbers. Codes are hashed, expire after
  `auth.otp_ttl_seconds` and are invalidated after `auth.otp_max_attempts` wrong tries.

## Authorisation (PRD §20.2–20.4)
* Role → capability → rule comes from the `capability_grants` table (seeded from
  `packages/db/seeds/reference/access.json`, editable). Rules: `own` (assigned squads), `self`
  (athlete/guardian), `inst`, `dist`, `div`, `state`, `read_only`, `approve`, `edit`.
* Services filter data with `policy.athleteFilter/coachFilter/institutionFilter(user, capability)`; single
  records use `policy.assertAthlete(...)` (404 when out of scope).
* Field masking (`policy/masking.ts`): medical notes need `medical.view`; minors' contacts need
  `athletes.manage` (or being the family); coach development data needs `coach_dev.view`.
* Break-glass: `POST /admin/break-glass {athleteId, reason}` gives time-boxed (`auth.break_glass_hours`)
  access to one out-of-scope athlete; always audited.

## Writes
* `Idempotency-Key` header on POST: a retry within 24 h replays the first response
  (`idempotent-replay: true`); reusing a key for another route is 409.
* GET responses carry a weak `ETag`; send `If-None-Match` to get `304`.
* Rate limits: `RATE_LIMIT_MAX` per minute per user/IP; OTP routes 5 per 15 minutes per number.

## Audit (FR-ADM-03)
Every successful write and every sensitive read appends to `audit_events` with
`hash = sha256(canonical(event + prevHash))`. `GET /admin/audit/verify` re-walks the chain and reports the
first broken event; `GET /admin/audit` searches events.

## Client
`@khel/api-client` (`packages/api-client`) wraps all of this for web and mobile: token storage interface,
one shared refresh on 401, `ApiError` with `problem` and `fieldErrors`, `NetworkError` for offline.
