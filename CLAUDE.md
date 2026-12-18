# CLAUDE.md

Rules for AI assistants working in this repository. Central Support System v1: routes every new support case to the right agent and records why.

## Working agreement

- One GitHub issue per session. Plan first and wait for my OK before changing files.
- Be careful with commits:
  - Before every commit, show me `git status` and the exact files being committed.
  - Only commit files that belong to the current issue.
  - Never use `git add .` or `git add -A`.
  - Never commit `.env` files, `node_modules`, build output, logs, `.claude/settings.local.json`, or anything that looks like a secret or token.
- Board time: Actual (h) is my real time on the issue, from start to Done, including my review. Not the AI's working time.
- No code without an issue.
- If the decision log (`docs/decision-log.md`) is silent, stop and ask.
- Never change a test to make it pass without asking.
- Never edit `seed/raw/`.
- Explain any new dependency.
- No credentials or real customer data.

## Commits

- Commit messages: `type(scope): summary (#N)`.
- The last commit of an issue ends with `Closes #N`.
- No attribution lines anywhere (commits, PRs, issues, code comments): no `Co-Authored-By`, no "Generated with Claude Code". AI use is recorded in `docs/ai-log.md`.

## Architecture rules

- ClickHouse is the only database.
- `packages/routing` is pure: no I/O, no `Date.now()`; `now` is an input.
- Luxon + IANA zones for all time math. Instants are stored as `DateTime64(3, 'UTC')`.
- All SQL in app code lives in `apps/api/src/repos`, using `{name:Type}` parameters. Tests may contain parameterised SQL for schema checks.
- Versioned tables use `ReplacingMergeTree(version, is_deleted)` and are read with `FINAL`.
- Fact tables are append-only: never `ALTER UPDATE` / `ALTER DELETE`.
- zod on every API input. Errors are returned as `{ error: { code, message, details } }`.

## Stack

- npm workspaces:
  - `packages/routing`: routing engine
  - `apps/api`: Fastify
  - `apps/web`: React + Vite + TanStack Query + Tailwind
- Vitest, Node 24, docker compose.

## Definition of done

- Acceptance criteria met.
- Tests pass.
- Typecheck and lint clean.
- Decision log updated.
- UI has loading, empty and error states, and keyboard access.
