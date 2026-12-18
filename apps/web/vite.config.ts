import { defineConfig } from 'vite';

// In development, /api goes to a locally running API. In Docker, nginx does the same.
export default defineConfig({
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
});
