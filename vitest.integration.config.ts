import { defineConfig } from 'vitest/config';

// Integration tests against the ClickHouse from docker compose (localhost:8123).
// Each test file works in its own throwaway database.
export default defineConfig({
  test: {
    include: ['{packages,apps}/*/src/**/*.int.test.ts'],
    globalSetup: ['apps/api/src/test/global-setup.ts'],
    setupFiles: ['apps/api/src/test/setup-env.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
