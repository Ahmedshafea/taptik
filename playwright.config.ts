import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end checks run against a built app (`npm run build && npm start`) on a
 * database that has the migrations and the demo data (`npm run db:seed`).
 * E2E_BASE_URL says where the app is; DATABASE_URL is the same database it uses.
 * In CI: .github/workflows/e2e.yml.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
