import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end and responsive tests (P20). The API and the web console run on their own ports against a
 * freshly seeded demo database, so a developer's running copy and data are never touched.
 */
const API_PORT = 4100;
const WEB_PORT = 5273;
const WEB = `http://localhost:${WEB_PORT}`;
const API = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: './tests',
  // The stories share one database and some change it, so they run one at a time in a fixed order.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: WEB,
    channel: process.env.E2E_BROWSER_CHANNEL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      command: 'node prepare.mjs && pnpm --filter @khel/api start',
      url: `${API}/api/v1/health`,
      timeout: 600_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        PGLITE_DIR: '.data/e2e',
        DEMO_MODE: 'true',
        META_API_KEY: '',
        JWT_SECRET: 'e2e-only-jwt-secret-not-for-any-real-deployment',
        QR_SIGNING_SECRET: 'e2e-only-qr-signing-secret',
        CORS_ORIGINS: WEB,
        QR_WEB_ORIGIN: WEB,
        RATE_LIMIT_MAX: '100000',
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: `pnpm --filter @khel/web exec vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: WEB,
      timeout: 120_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      stdout: 'ignore',
      env: { VITE_API_URL: API, E2E_ISOLATED: '1' },
    },
  ],
});
