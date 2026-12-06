import { defineConfig } from 'vitest/config';

// Root runner: every workspace with its own vitest config is a project.
export default defineConfig({
  test: {
    projects: ['packages/*/vitest.config.ts', 'apps/*/vitest.config.ts', 'scripts/vitest.config.ts'],
  },
});
