# Phase 20 — Hardening, end-to-end regression and final report

**Priority:** P0 · **Depends on:** all phases
**Owned paths:** `e2e/**`, `docs/**`, `README.md`, `FINAL_REPORT.md`

## Objective and scope
Prove the platform works as one product: complete demo-story E2E tests across roles, responsive and
accessibility checks, performance and security sweeps, offline regression, demo polish and documentation.

## Features implemented
* Playwright E2E (API + web on a freshly seeded PGlite demo DB):
  1. Coach: sign in → Today → attendance with 3 absences → session log → offline toggle → sync.
  2. Test day: QR/athlete pick → enter results → instant feedback → submit.
  3. Athlete profile: four metrics → detail → explanation → goal.
  4. Alert → case → intervention → follow-up → resolve.
  5. District officer: dashboard drill-down → DQ workbench verify → talent watchlist (masked) → coach review.
  6. Gamification: badges, leaderboard filters, record distance.
  7. Guardian portal: Hindi summary, consent withdrawal.
  8. Admin: change a metric weight → athlete metric score changes (no code change).
* Responsive: key screens at 375×812, 768×1024, 1280×800, 1440×900 — no horizontal overflow, nav adapts.
* Accessibility: axe-core scan on key pages; keyboard navigation of shell and charts' table views.
* Performance: API p95 for profile, dashboard, search on demo data; web bundle size budget.
* Security: authorization sweep (every route × anonymous/coach/out-of-scope), security headers, input
  validation fuzz on key endpoints, secrets scan, dependency audit.
* Offline/sync regression: mobile engine scenario tests + PWA queue E2E.
* Demo: guided tour, presenter mode, one-click reset < 5 min.
* Docs: README (setup, scripts, architecture), API docs link, deployment guide (PostgreSQL, env, build),
  methodology note; `FINAL_REPORT.md`.

## Detailed tasks
See IMPLEMENTATION_PLAN P20-T01…T09.

## Tests
This phase *is* the regression gate: full unit/integration suite + E2E + responsive + a11y + perf.

## Acceptance criteria
* All suites green; known limitations documented; final report lists completed features, test results and
  remaining work.

## Completion checklist
- [x] T01 E2E  - [x] T02 responsive  - [x] T03 a11y  - [x] T04 perf  - [x] T05 security
- [x] T06 offline  - [x] T07 demo polish  - [x] T08 docs  - [x] T09 final report
- [x] T08 follow-up (13-12-2026) — Refresh the README with a verified live demo path, sample drill, architecture and local setup.

## Known issues and next steps
* Field validation items marked **[C]** in the PRD remain dependent on the department and the pilot.
* Not yet run against a real PostgreSQL 16 server or on a phone (I-04, I-15); refresh token in
  localStorage (I-12); scheduler and rate limits are per process (I-08, I-18); performance gated for a
  single client (I-20); four accepted moderate transitive advisories (I-19). Details and the order of the
  remaining work are in `FINAL_REPORT.md`.
* Found and fixed in this phase: offline web save waiting forever, district dashboard 500 on an unnamed test
  day, empty talent watchlist on a new deployment, a day of overlapping replaced weights, reason codes shown
  to families, slow state dashboard (now cached), focus not returned after dialogs, two top-bar labels,
  level card overflow on tablets.
