# support-case-router

## End-to-end tests

Four Playwright journeys run against the running stack: each screen loads with data, creating a case lands on its routing explanation, the S3 escalation shows its reasons, and editing an agent shows a clear message when someone else changed it.

```sh
docker compose up -d --build
npx playwright install chromium   # once, downloads the test browser
npm run test:e2e
```

- To use a browser that is already installed instead of downloading one, set `E2E_BROWSER_CHANNEL` to `msedge` or `chrome`.
- `E2E_BASE_URL` points the tests at another address (default `http://localhost:8080`).
- The tests need the seeded scenario data. Each run adds one case, because cases are append-only; the test agent is deleted again.
