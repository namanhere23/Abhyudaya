# Phase 01 — Foundation and tooling

**Priority:** P0 · **Depends on:** none · **Unblocks:** every phase
**Owned paths:** `/package.json`, `/pnpm-workspace.yaml`, `/tsconfig.base.json`, `/eslint.config.mjs`,
`/.prettierrc`, `/vitest.workspace.ts`, `/scripts/`, `/docs/`, planning documents

## Objective and scope
Create a reproducible monorepo that every later phase builds on: workspace layout, TypeScript and lint
configuration, the test runner, architecture decision records, the planning documents and a terminal
progress reporter.

## Features implemented
* pnpm workspace with `apps/*`, `packages/*`, `e2e`.
* Root scripts: `dev`, `build`, `test`, `test:e2e`, `typecheck`, `lint`, `format`, `db:*`, `progress`.
* Strict TypeScript base configuration shared by every package.
* ESLint (typescript-eslint, react-hooks) and Prettier.
* Vitest workspace so `pnpm test` runs every package's suite.
* `docs/` with the PRD, ADR-0001 (stack) and ADR-0002 (offline sync).
* `scripts/progress.mjs`: parses `IMPLEMENTATION_PROGRESS.md`, prints the progress line and rewrites the
  summary block.

## Detailed tasks
| ID | Task |
| --- | --- |
| P01-T01 | `git init -b main`, `.gitignore` (node_modules, dist, .data, .env, coverage, playwright output), `.editorconfig`, `.env.example` |
| P01-T02 | `pnpm-workspace.yaml`, root `package.json` with scripts and engines (Node ≥ 22) |
| P01-T03 | `tsconfig.base.json` (strict, ES2022, bundler resolution), ESLint flat config, Prettier |
| P01-T04 | `vitest.workspace.ts` listing every package project |
| P01-T05 | `docs/PRD.md` (copy), `docs/adr/0001-stack.md`, `docs/adr/0002-offline-sync.md` |
| P01-T06 | `AGENTS.md`, `IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_PROGRESS.md`, `implementation/PHASE_01..20.md` |
| P01-T07 | `scripts/progress.mjs` + `pnpm progress` |
| P01-T08 | Smoke test (`scripts/progress.test.mjs` via Vitest) proving the toolchain and reporter work |

## Files and modules involved
Root configuration files, `scripts/`, `docs/`, `implementation/`.

## Expected outcomes
`pnpm install && pnpm test && pnpm progress` succeed on a clean checkout.

## Tests
* **Unit:** progress parser counts statuses per phase and overall; summary rewrite is idempotent.
* **Integration:** `pnpm test` discovers suites in every workspace.
* **E2E:** not applicable in this phase.

## Acceptance criteria
* Fresh clone → `pnpm install` → `pnpm test` exits 0.
* `pnpm progress` prints `[Khel Pragati] Phase NN/20 · tasks X/181 (Y%) …` and updates the summary block.
* ADRs explain the deviation from the PRD stack.

## Completion checklist
- [x] T01 repo hygiene files
- [x] T02 workspace + scripts
- [x] T03 TS/ESLint/Prettier
- [x] T04 Vitest workspace
- [x] T05 docs + ADRs
- [x] T06 planning docs
- [x] T07 progress reporter
- [x] T08 smoke test green

## Known issues and next steps
* No Docker or PostgreSQL on the build machine → PGlite is the default database (ADR-0001).
* Next: Phase 02 shared core.
