import { defineConfig } from 'vitest/config';

// Unit tests only: fast, no Docker needed. Integration tests use vitest.integration.config.ts.
export default defineConfig({
  test: {
    include: ['{packages,apps}/*/src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.int.test.ts'],
  },
});
