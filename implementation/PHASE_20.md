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
- [ ] T01 E2E  - [ ] T02 responsive  - [ ] T03 a11y  - [ ] T04 perf  - [ ] T05 security
- [ ] T06 offline  - [ ] T07 demo polish  - [ ] T08 docs  - [ ] T09 final report

## Known issues and next steps
* Field validation items marked **[C]** in the PRD remain dependent on the department and the pilot.
