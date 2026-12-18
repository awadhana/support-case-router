import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests only: fast, no Docker needed. Integration tests use vitest.integration.config.ts.
export default defineConfig({
  // Tests use the routing engine's source, so no build step is needed first.
  resolve: {
    alias: {
      '@scr/routing': fileURLToPath(new URL('./packages/routing/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['{packages,apps}/*/src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.int.test.ts'],
  },
});
