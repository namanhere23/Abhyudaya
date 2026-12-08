import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: /99-design-audit/, workers: 1, timeout: 900_000,
  use: { baseURL: 'http://localhost:5173', locale: 'en-IN', timezoneId: 'Asia/Kolkata' },
});
