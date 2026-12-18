import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests of the key journeys, run against the stack started by `docker compose up`.
 * E2E_BASE_URL points them at another address. E2E_BROWSER_CHANNEL (for example `msedge` or
 * `chrome`) uses a browser already on the machine instead of Playwright's own Chromium.
 */
const channel = process.env.E2E_BROWSER_CHANNEL;

export default defineConfig({
  testDir: 'e2e',
  // One at a time: the journeys write to the same database.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  reporter: 'list',
  timeout: 30_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'off',
    ...(channel === undefined ? {} : { channel }),
  },
});
