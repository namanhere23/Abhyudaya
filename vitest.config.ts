import { defineConfig } from 'vitest/config';

// Root runner: every workspace with its own vitest config is a project.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/api', 'apps/web', 'apps/mobile', 'scripts'],
  },
});
