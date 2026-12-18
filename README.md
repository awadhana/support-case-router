# Central Support System

[![CI](https://github.com/awadhana/support-case-router/actions/workflows/ci.yml/badge.svg)](https://github.com/awadhana/support-case-router/actions/workflows/ci.yml)

Version 1 of a support tool that routes every new case to the right agent and records why. A case comes in, the routing engine picks an owner (or escalates), and the decision is stored with every agent it considered, so anyone can read why the case went where it did.

- **Stack:** TypeScript, Node.js 24 (Fastify), React (Vite), ClickHouse, Docker Compose.
- **Routing engine:** a pure module in `packages/routing` with no I/O and no clock; the time is an input.
- **Board:** [GitHub Project](https://github.com/users/awadhana/projects/10). Every commit references its issue.

## Run it

You need Git and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose v2), running, and ports 8080 and 8123 free. Nothing else: Node is only needed for the tests and the scenario script.

```sh
git clone https://github.com/awadhana/support-case-router.git
cd support-case-router
docker compose up --build -d
```

The first start downloads the ClickHouse, Node and nginx images, builds the API and the web app, creates the tables, imports the raw agent export, seeds the scenario week and routes its cases. Allow a few minutes for the downloads; with the images already on the machine it took 22 seconds from a fresh clone (measured on 2026-12-18). The command returns once all three services are healthy, which `docker compose ps` confirms. Then open:

- **App:** http://localhost:8080
- **API health:** http://localhost:8080/api/health, which answers `{"status":"ok","clickhouse":"ok"}`

No `.env` file is needed. The defaults in `.env.example` are for local use only.

To stop it, run `docker compose down`. To start again from empty data, run `docker compose down -v` and then `docker compose up --build -d`.

## What to look at

The data is the scenario week from the brief, 15 to 19 March 2027: 10 agents, 9 accounts and 15 cases, including the five scenarios S1 to S5.

| Screen | Address | It answers |
|---|---|---|
| Cases | http://localhost:8080/cases | Who has each case. Filter by outcome and severity; a row opens its explanation. |
| Routing explanation | http://localhost:8080/cases/S2 | Why this case went where it did: the answer first, then the steps, then every agent considered. http://localhost:8080/cases/S3 is an escalation. |
| New case | http://localhost:8080/cases/new | Create a case; it is routed at once and its explanation opens. |
| Agents | http://localhost:8080/agents | Who can take cases and who is on shift right now. Click a name to edit. |
| Availability | http://localhost:8080/availability | Working hours and time off per agent for a week, on a UTC timeline. |
| Manager view | http://localhost:8080/manager | Load per agent and the reasons agents were left out, for a date range. |

The scenario week is in the future, so "on shift now" on the Agents screen and "This week" on the other screens show today instead.

## The five scenarios

`docs/scenario-results.md` holds the outcome and the system's explanation for S1 to S5. To produce it again, with the stack running and Node 24 installed:

```sh
npm run scenarios
```

The script sends each scenario to `POST /api/cases`, reads the explanation back and compares it with the seeded case of the same name. It adds five cases to the data; `docker compose down -v` removes them.

## Tests

The tests need [Node.js 24](https://nodejs.org/) and, except for the unit tests, the running stack.

```sh
npm ci
npm test                  # unit tests, no Docker needed
npm run test:integration  # API and ClickHouse tests, need the stack running
npm run typecheck
npm run lint
```

The integration tests use their own databases in the running ClickHouse and remove them again, so they do not touch the app's data.

GitHub Actions runs the build, typecheck, lint, format check and unit tests on every push, and the integration tests against a ClickHouse service container ([workflow](.github/workflows/ci.yml)).

### End-to-end tests

Four Playwright journeys run against the running stack: each screen loads with data, creating a case lands on its routing explanation, the S3 escalation shows its reasons, and editing an agent shows a clear message when someone else changed it.

An accessibility scan ([axe-core](https://github.com/dequelabs/axe-core)) also runs on every screen and on the open panels: WCAG 2.1 A and AA plus axe's best practices, with no violation allowed. It finds what a machine can find, such as contrast, names, labels and roles; it does not replace a check with a keyboard and a screen reader.

```sh
npx playwright install chromium   # once, downloads the test browser
npm run test:e2e
```

- To use a browser that is already installed instead of downloading one, set `E2E_BROWSER_CHANNEL` to `msedge` or `chrome`: `E2E_BROWSER_CHANNEL=msedge npm run test:e2e` in bash, or `$env:E2E_BROWSER_CHANNEL='msedge'; npm run test:e2e` in PowerShell.
- `E2E_BASE_URL` points the tests at another address (default `http://localhost:8080`).
- The tests need the seeded scenario data. Each run adds one case, titled "E2E test case", because cases are append-only; the test agent is deleted again.

## Where things are

| Path | What |
|---|---|
| `packages/routing` | The routing engine: level, filters, scoring, tie-break, fallback, the decision record. Pure and fully tested. |
| `apps/api` | Fastify API. All SQL is in `apps/api/src/repos`; migrations are in `apps/api/migrations`. |
| `apps/web` | React app served by nginx, which also forwards `/api` to the API. |
| `seed/raw` | The raw agent export, imported once at the first start. Never edited by hand. |
| `seed` | Accounts and the cases of the scenario week. |
| `e2e` | Playwright journeys and the accessibility scan. |

## Documents

For the support team: [Central Support System: how case routing works](https://app.notion.com/p/Central-Support-System-how-case-routing-works-43adc948890a81d386f4e39e0b31b91c) on Notion. It covers how routing works, the four screens, scenario results, decisions and data issues.

- [Decision log](docs/decision-log.md): every rule the system follows and why, the data issues found in the export, and the stakeholder requests.
- [Data model](docs/data-model.md): the ClickHouse tables, the analytics queries and the known limitations.
- [Import report](docs/import-report.md): every change the importer made to the raw export, row by row.
- [Scenario results](docs/scenario-results.md): S1 to S5 with their explanations.
- [Design note](docs/design-note.md): the idea behind the system on half a page.
- [AI log](docs/ai-log.md): how AI tools were used and how their output was checked.
- [Retro](docs/retro.md): estimate against actual, what I would change, and the cut list.
- [Backlog](backlog.md): the tasks behind the board, with estimates and acceptance criteria.
