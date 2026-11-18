import { defineConfig } from '@playwright/test';

/**
 * Browser end-to-end tests against the full Docker stack (`docker compose up`).
 * They use the installed Google Chrome, so no browser download is needed.
 */
export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
});
