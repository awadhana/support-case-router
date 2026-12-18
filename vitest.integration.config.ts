import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Integration tests against the ClickHouse from docker compose (localhost:8123).
// Each test file works in its own throwaway database.
export default defineConfig({
  // Same as vitest.config.ts: use the routing engine's source, no build step first.
  resolve: {
    alias: {
      '@scr/routing': fileURLToPath(new URL('./packages/routing/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['{packages,apps}/*/src/**/*.int.test.ts'],
    globalSetup: ['apps/api/src/test/global-setup.ts'],
    setupFiles: ['apps/api/src/test/setup-env.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
