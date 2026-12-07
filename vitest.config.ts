import { cpus, totalmem } from 'node:os';
import { defineConfig } from 'vitest/config';

// Each API and database test file runs its own embedded Postgres (PGlite, WebAssembly), which can take
// 1–2 GB at its peak. One worker per CPU ran out of memory on an 18-core, 16 GB machine ("Array buffer
// allocation failed"), so workers are capped at one per 2 GB of RAM. VITEST_MAX_WORKERS overrides it.
const byMemory = Math.max(1, Math.floor(totalmem() / 2 ** 31));
const maxWorkers =
  Number(process.env.VITEST_MAX_WORKERS) || Math.min(Math.max(1, cpus().length - 1), byMemory);

// Root runner: every workspace with its own vitest config is a project.
export default defineConfig({
  test: {
    maxWorkers,
    projects: ['packages/*/vitest.config.ts', 'apps/*/vitest.config.ts', 'scripts/vitest.config.ts'],
  },
});
