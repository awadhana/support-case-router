# Backlog

Central Support System v1. Issue numbers below are the GitHub issue numbers. Epics are #1-#9, tasks are #10-#63.

- **Priority:** P0 = must have for v1, P1 = should have, P2 = nice to have.
- **MVP line:** P0 and P1 are Above line. P2 is Below line and is cut unless time remains.
- **Size:** XS, S, M (relative effort). **Estimate:** hours.
- **Estimates assume AI-assisted work** (Claude Code drafts, I review and test), against the brief's 6-8 h timebox.
- **Totals:** 10.5 h in total, 8.45 h Above line and 2.05 h Below line. #14 (0.1 h) was cut and is not counted.
- **Below the line:** #13 CI, #34 health and errors (folded into #28), #37 Q3, #44 accessibility audit (basics stay in each screen's criteria), #53 demo script, #55 re-route, #56 auth, #57 OpenAPI, #62 confirm action for data flags, #63 safe retry on case creation. Nothing the brief explicitly requires is below the line.

## Epics

### #1 E0 Planning & setup
Board, repo scaffold, one-command boot, CI and the questions to the recruiter. Tasks #10-#14.

### #2 E1 ClickHouse data model
Versioned and append-only tables and the migration runner, as described in `docs/data-model.md`. Tasks #15-#17.

### #3 E2 Data import & validation
Raw export kept verbatim, importer that fixes D1-D10, seed accounts and cases. Tasks #18-#20.

### #4 E3 Routing engine
Pure `packages/routing` module implementing the brief's rules and DL-01 to DL-13, fully tested. Tasks #21-#27 and #55.

### #5 E4 API & routing service
Fastify API for agents, skills, availability, accounts and cases, plus persistence and notifications. Tasks #28-#34 and #56-#63.

### #6 E5 Manager analytics
Analytical queries over routing records that power the manager view. Tasks #35-#37.

### #7 E6 Frontend
The four manager screens plus the manager view, in one consistent visual system. Tasks #38-#44 and #54.

### #8 E7 Stakeholder requests
Triage and outcome of the three stakeholder requests. Tasks #45-#47.

### #9 E8 Docs & delivery
README, scenario results, Notion docs, AI log, retro and demo. Tasks #48-#53.

## Tasks

### #10 Board, fields and backlog
Parent: #1 | P0 | XS | 0.25 h | Above line

Set up the GitHub Projects board with the fields and load this backlog as issues.

- [ ] Board has Status, Priority, Size, Estimate and MVP fields
- [ ] Epics #1-#9 and tasks #10-#58 exist as issues, each task linked to its epic
- [ ] Every task has acceptance criteria, priority, size and an MVP value
- [ ] Board has a view grouped by MVP line

### #11 Scaffold monorepo, commit starter docs
Parent: #1 | P0 | XS | 0.1 h | Above line

Create the npm workspaces layout and commit CLAUDE.md, the decision log and the AI log.

- [ ] npm workspaces for `packages/routing`, `apps/api` and `apps/web` on Node 24
- [ ] `CLAUDE.md`, `docs/decision-log.md` and `docs/ai-log.md` committed
- [ ] TypeScript, Vitest and lint configured at the root
- [ ] Commits reference this issue, with no attribution lines

### #12 One-command boot with Docker Compose
Parent: #1 | P0 | S | 0.25 h | Above line

`docker compose up` starts ClickHouse, the API and the web app with seed data loaded.

- [ ] One `docker compose up` from a clean clone starts all services
- [ ] Migrations and seed run automatically and are safe to run twice
- [ ] API waits for a healthy ClickHouse before starting
- [ ] No credentials committed; defaults live in an example env file

### #13 CI typecheck/lint/test
Parent: #1 | P2 | XS | 0.15 h | Below line

GitHub Actions runs typecheck, lint and tests on every push and pull request.

- [ ] Workflow runs typecheck, lint and Vitest on push and pull request
- [ ] A failing test fails the build
- [ ] Runs on Node 24

### #14 Clarifying questions to recruiter
Parent: #1 | P1 | XS | 0.1 h | Cut

Cut on 2026-12-18: there is no time left for answers before the deadline. The assumptions are in `docs/decision-log.md`.

Send the questions the brief leaves open, and record the answers in the decision log.

- [ ] Questions sent, covering gaps such as criticality 0, overnight shifts and the `CET` zone
- [ ] Assumptions made while waiting are recorded in `docs/decision-log.md`
- [ ] Answers, when they arrive, update the affected decisions

### #15 Schema: versioned tables
Parent: #2 | P0 | S | 0.15 h | Above line

Create `agents`, `skills`, `time_off` and `accounts` as ReplacingMergeTree tables.

- [ ] Tables use `ReplacingMergeTree(version, is_deleted)` with the ordering keys in `docs/data-model.md`
- [ ] Instants are `DateTime64(3, 'UTC')`
- [ ] An edit inserts a new version, and `SELECT ... FINAL` returns only the latest
- [ ] A row with `is_deleted = 1` is hidden by `FINAL`

### #16 Schema: append-only tables
Parent: #2 | P0 | XS | 0.1 h | Above line

Create `cases`, `routing_decisions`, `routing_candidates` and `notifications` as MergeTree tables, plus the `routing_configs` lookup.

- [ ] MergeTree tables with `PARTITION BY toYYYYMM(...)` and the ordering keys in `docs/data-model.md`
- [ ] No code path uses `ALTER UPDATE` or `ALTER DELETE`
- [ ] `routing_candidates` stores one row per agent considered, with exclusion reasons, score and rank

### #17 Migration runner
Parent: #2 | P0 | XS | 0.1 h | Above line

Apply numbered SQL migration files in order and record which have run.

- [ ] Migrations apply in order on boot
- [ ] Applied migrations are recorded and skipped on the next run
- [ ] A failed migration stops boot with a clear error

### #18 Commit raw export verbatim, errors included
Parent: #3 | P0 | XS | 0.05 h | Above line

Commit the brief's agents and time-off data to `seed/raw/` exactly as given.

- [ ] Agents and time-off data match the brief, including D1-D10 errors
- [ ] Files are never edited after this commit (see `CLAUDE.md`)
- [ ] A README note in `seed/raw/` says the data is the raw export

### #19 Importer: validate, fix D1-D10, report
Parent: #3 | P0 | S | 0.35 h | Above line

Validate the raw export with zod, apply the D1-D10 fixes and write `docs/import-report.md`.

- [ ] Each of D1-D10 is fixed as in `docs/decision-log.md` and flagged in `data_flags` where the log says so
- [ ] Date-only and local time-off rows are converted to UTC `[start, end)` per DL-04
- [ ] `docs/import-report.md` lists every change, row by row
- [ ] Unit tests cover each fix

### #20 Seed >=8 accounts (criticality 0-5) and >=15 cases incl. S1-S5
Parent: #3 | P0 | XS | 0.15 h | Above line

Seed accounts and cases that exercise every rule, including the brief's five scenarios.

- [ ] At least 8 accounts covering every criticality from 0 to 5
- [ ] At least 15 cases, including S1-S5 with the brief's received times, criticality, severity and skills
- [ ] Cases are stored without outcomes; routing them is #31
- [ ] No real customer data

### #21 Availability: local hours, overnight, DST, time off
Parent: #4 | P0 | S | 0.35 h | Above line

Decide whether an agent is working at a given instant, in the agent's IANA zone.

- [ ] "Working now" uses weekly local hours and the IANA zone at the case's received time (DL-03)
- [ ] An overnight shift belongs to the day it starts (Liam 22:00-06:00, D9)
- [ ] Time off is `[start, end)` in UTC (DL-04)
- [ ] Tests cover the 2027-03-14 US DST change and Europe still on winter time

### #22 Eligibility filters + reason codes
Parent: #4 | P0 | XS | 0.15 h | Above line

Filter agents by level, availability, time off and severity, recording a reason code for every exclusion.

- [ ] Criticality 0-3 targets L1 and 4-5 targets L2, and severity never changes the level (DL-01)
- [ ] Criticality 0 routes like 1-3 and is recorded as 0, meaning "not specified" (DL-02)
- [ ] Every excluded agent has every reason code that applies: `WRONG_LEVEL`, `NOT_WORKING`, `ON_TIME_OFF`, `SEVERITY_NOT_ALLOWED`, `EMEA_L1_SEV2_AFTER_15` (DL-16)
- [ ] An agent with no severities is never eligible (D6)

### #23 Skill scoring
Parent: #4 | P0 | XS | 0.1 h | Above line

Rank eligible agents by mean proficiency over the required skills.

- [ ] Score is mean proficiency over required skills, missing = 0, shown 0-100% (DL-05)
- [ ] Zero skill match stays eligible, is ranked last and is flagged `NO_SKILL_MATCH` (DL-06)
- [ ] Per-skill breakdown is returned for the explanation

### #24 Tie-break
Parent: #4 | P0 | XS | 0.1 h | Above line

Break equal scores fairly and deterministically.

- [ ] Fewest assignments in the last 7 days, then least recently assigned, then email A-Z (DL-07)
- [ ] Load data is passed in as input, so the engine stays pure
- [ ] Tests cover each tie-break level

### #25 L3 fallback + escalation
Parent: #4 | P0 | XS | 0.1 h | Above line

When nobody at the target level is eligible, try L3 on shift, then escalate.

- [ ] Nobody eligible -> L3 on shift with the same filters -> else `ESCALATED` (DL-08)
- [ ] No case is ever left unassigned
- [ ] The stage (`PRIMARY`, `L3_FALLBACK`, `NONE`) is recorded

### #26 Decision record + summary
Parent: #4 | P0 | XS | 0.15 h | Above line

Return a complete decision record with a plain-language summary.

- [ ] Record lists every agent considered, why each was excluded or ranked, and who won (brief rule 8)
- [ ] `decided_at` = business time from the `now` input (DL-12)
- [ ] Record includes a hash of the routing config (DL-13)
- [ ] Summary is one or two readable sentences

### #27 Golden tests: S1 Liam O'Connor, S2 Carla Mendes + notify, S3 ESCALATED, S4 ESCALATED, S5 Arjun Nair + notify
Parent: #4 | P0 | XS | 0.15 h | Above line

Lock the brief's five scenarios as tests against the imported data.

- [ ] S1 -> Liam O'Connor, S2 -> Carla Mendes with notification, S5 -> Arjun Nair with notification
- [ ] S3 and S4 -> `ESCALATED`, with the escalation notification
- [ ] Each test asserts the exclusion reasons that explain the result

### #28 Agents API
Parent: #5 | P0 | S | 0.3 h | Above line

Create, edit, list and search agents, including skills and severities.

- [ ] CRUD endpoints with zod validation on every input, and validation errors list the failing fields in `details`
- [ ] An edit inserts version + 1, and reads use `FINAL` (DL-21)
- [ ] Edits and deletes send `expectedVersion`; a stale one gets 409 `VERSION_CONFLICT` and writes nothing (DL-22)
- [ ] Search and filter by name, email, level, region and skill
- [ ] Every API error uses `{ error: { code, message, details } }` (one shared handler), and `GET /health` reports API and ClickHouse status

### #29 Time off + availability API
Parent: #5 | P0 | XS | 0.15 h | Above line

Manage time off and return availability across regions for a time range.

- [ ] Create and delete time off, stored as UTC `[start, end)` (DL-04)
- [ ] Availability endpoint returns working blocks and time off per agent for a range
- [ ] Inputs validated with zod

### #30 Accounts + cases API, POST /cases routes
Parent: #5 | P0 | S | 0.25 h | Above line

Manage accounts and create cases, with routing run once at creation.

- [ ] Accounts CRUD with criticality 0-5 validated
- [ ] `POST /cases` stores the case and routes it once (DL-10)
- [ ] Response includes the outcome and the winner, or the escalation
- [ ] Severity accepted only as 1-3

### #31 Routing service persist
Parent: #5 | P0 | S | 0.25 h | Above line

Load inputs from ClickHouse, call the pure engine and store the result.

- [ ] Writes one `routing_decisions` row and one `routing_candidates` row per agent considered
- [ ] `recorded_at` = wall clock, `decided_at` = business time (DL-12)
- [ ] A re-route appends a new decision and never updates rows (DL-10)
- [ ] All SQL lives in `apps/api/src/repos` with `{name:Type}` parameters
- [ ] On startup, routes any case with no decision, in received order, through this same service (seeded cases included)

### #32 Mock webhook, urgent crit 4-5 escalations
Parent: #5 | P0 | XS | 0.1 h | Above line

Send mocked notifications for assignments and escalations.

- [ ] Sev-1/2 assignment -> mock webhook to the agent (DL-09)
- [ ] Every escalation -> escalation channel, urgent for criticality 4-5
- [ ] Every notification is stored in `notifications`

### #33 Explanation endpoint
Parent: #5 | P0 | XS | 0.1 h | Above line

Return everything the routing explanation screen needs for one case.

- [ ] Returns the latest decision plus all candidates with reasons, scores and ranks
- [ ] Includes earlier decisions when a case was re-routed
- [ ] 404 in the standard error shape for an unknown case

### #34 Health + consistent errors
Parent: #5 | P2 | XS | 0 h | Below line

Folded into #28: the shared error handler and health check are part of the first API task.

- [ ] Error shape, validation details and `GET /health` are covered by #28's acceptance criteria
- [ ] Closed as folded into #28 once #28 is done

### #35 Q1 load per agent
Parent: #6 | P0 | XS | 0.1 h | Above line

Analytical query and endpoint: assignments per agent over a time range.

- [ ] Returns assignments and Sev-1/2 assignments per agent, including agents with zero
- [ ] Also returns totals for the range: decisions, assigned, Sev-1/2 assigned and escalated (DL-35)
- [ ] Time range is a `{name:Type}` parameter
- [ ] Query documented in `docs/data-model.md`

### #36 Q2 exclusion reasons
Parent: #6 | P0 | XS | 0.1 h | Above line

Analytical query and endpoint: why agents were excluded, by reason code.

- [ ] Uses `arrayJoin` over `exclusion_reasons` and counts exclusions, cases and agents
- [ ] Counts only rows without `WRONG_LEVEL` that belong to a stored decision (DL-36)
- [ ] Time range is a `{name:Type}` parameter
- [ ] Query documented in `docs/data-model.md`

### #37 Q3 escalation rate by criticality/hour
Parent: #6 | P2 | XS | 0.1 h | Below line

Analytical query: share of cases escalated by criticality and hour of day.

- [ ] Returns the escalation rate per criticality and UTC hour
- [ ] Uses the latest decision per case
- [ ] Shown in the manager view if built

### #38 UI foundation
Parent: #7 | P0 | M | 0.35 h | Above line

Layout, navigation, design tokens and shared components for every screen.

- [ ] React + Vite + TanStack Query + Tailwind with a shared API client
- [ ] Consistent type scale, colours and spacing across screens
- [ ] Shared loading, empty and error state components
- [ ] Navigation works by keyboard

### #39 Agent directory
Parent: #7 | P0 | M | 0.5 h | Above line

Search, filter, and create or edit agent profiles, skills and severities.

- [ ] Search by name or email and filter by level, region and skill
- [ ] Create and edit forms validated, with skills 1-5 and severities 1-3
- [ ] Data-quality flags from the importer are visible on the profile
- [ ] Loading, empty and error states; keyboard access with visible focus and labelled controls

### #40 Availability screen
Parent: #7 | P0 | M | 0.5 h | Above line

Timeline across regions showing working hours and time off.

- [ ] Shows the scenario week 2027-03-15 to 2027-03-19 by default
- [ ] Working hours shown in the agent's local time and a shared reference time
- [ ] Time off is visually distinct (not by colour alone) and can be added or removed
- [ ] Loading, empty and error states; keyboard access with visible focus and labelled controls

### #41 Case queue
Parent: #7 | P0 | S | 0.3 h | Above line

Create a case and see where it went.

- [ ] Form to create a case with account, severity, skills and received time
- [ ] List shows each case's outcome and owner, with escalations clearly marked
- [ ] A case with no decision shows as not routed, with a note that it is routed at the next API start (DL-33)
- [ ] Each case links to its routing explanation
- [ ] Loading, empty and error states; keyboard access with visible focus, labelled fields and announced form errors

### #42 Routing explanation, readable in 30 s
Parent: #7 | P0 | M | 0.4 h | Above line

Explain why a case went where it did, readable in under 30 seconds.

- [ ] Leads with the winner or escalation and a one-line reason
- [ ] Lists every agent considered with exclusion reasons, score and rank
- [ ] Shows the agent's local time at the decision, and shows criticality 0 as "not specified"
- [ ] Loading, empty and error states; keyboard access with visible focus

### #43 Manager view
Parent: #7 | P1 | S | 0.25 h | Above line

Dashboard powered by Q1 and Q2.

- [ ] Shows load per agent (Q1) and exclusion reasons (Q2) for a selectable range
- [ ] Charts have readable labels and a text alternative
- [ ] Loading, empty and error states; keyboard access with visible focus

### #44 Accessibility pass
Parent: #7 | P2 | XS | 0.15 h | Below line

A dedicated audit beyond the basics already in each screen's acceptance criteria (#38-#43).

- [ ] Every control reachable and usable by keyboard, with visible focus
- [ ] Form fields have labels, and errors are announced
- [ ] Colour contrast meets WCAG AA

### #45 Head of Support request, Decision: Push back
Parent: #8 | P1 | XS | 0.05 h | Above line

Request: "Our biggest accounts should never wait. If no L2 is free for a criticality 5 account, give it to whoever is online, any level." Decision: Push back, counter-offer: urgent escalation for criticality 4-5.

- [ ] Decision and reasoning recorded in `docs/decision-log.md` and on the board
- [ ] Counter-offer delivered by #32: escalations for criticality 4-5 are urgent
- [ ] Reply to the stakeholder drafted

### #46 EMEA L1 cut-off, Decision: Build
Parent: #8 | P1 | S | 0.2 h | Above line

Request: "My L1s are drowning. Please stop sending EMEA L1s Sev-2 cases after 15:00 their time." Decision: Build, reason code `EMEA_L1_SEV2_AFTER_15`.

- [ ] EMEA L1s are excluded from Sev-2 cases from 15:00 in their local time
- [ ] Excluded agents carry reason code `EMEA_L1_SEV2_AFTER_15`
- [ ] Tests cover just before and at 15:00 local, in the agent's zone
- [ ] Rule is part of the routing config, so the config hash changes (DL-13)

### #47 RevOps billing, Decision: Defer
Parent: #8 | P1 | XS | 0.05 h | Above line

Request: "Billing cases should skip the level system and go straight to whoever has the highest billing skill." Decision: Defer, because it ignores availability and makes one person a single point of failure.

- [ ] Decision and reasoning recorded in `docs/decision-log.md` and on the board
- [ ] Listed in the cut list with what would make it worth revisiting
- [ ] Reply to the stakeholder drafted

### #48 README + clean-clone test
Parent: #9 | P0 | S | 0.2 h | Above line

README that gets a grader running in under 5 minutes.

- [ ] Prerequisites, one command to start, and the URLs to open
- [ ] Tested from a fresh clone on a clean machine
- [ ] Links to the board, Notion docs, decision log and AI log

### #49 Run S1-S5 through the API, publish results
Parent: #9 | P0 | XS | 0.1 h | Above line

Route the five scenarios through the running API and publish the outcomes.

- [ ] S1-S5 created through `POST /cases`, not inserted directly
- [ ] Results table lists each case's owner or escalation with the system's explanation
- [ ] Results match the golden tests in #27

### #50 Notion docs
Parent: #9 | P0 | M | 0.5 h | Above line

The page the support team would use after launch.

- [ ] Routing overview with a diagram, written for a non-engineer
- [ ] Architecture and ClickHouse data model
- [ ] Decision log, data issues and S1-S5 results
- [ ] Design note, board, retro and AI log

### #51 AI log
Parent: #9 | P0 | S | 0.25 h | Above line

Complete `docs/ai-log.md` as the brief asks.

- [ ] Tools used and for what, with a session log row per issue
- [ ] Two or three worked examples: prompt, result, kept or thrown away
- [ ] At least one place the output was not trusted, and why
- [ ] How AI-written code was checked

### #52 Retro
Parent: #9 | P0 | XS | 0.15 h | Above line

Half-page retro.

- [ ] Estimate against actual time, per epic
- [ ] What I would change and what I would build next
- [ ] Cut list, including the decision on each stakeholder request

### #53 Demo script
Parent: #9 | P2 | XS | 0.15 h | Below line

Script for the 20-minute live demo.

- [ ] Walks through the four screens using S1-S5
- [ ] Covers the board walkthrough and AI usage slots
- [ ] Includes a fallback if the live app fails

### #54 Playwright end-to-end tests
Parent: #7 | P1 | S | 0.3 h | Above line

End-to-end tests of the key journeys, against the running Docker stack. Moved above the line on 2026-12-18.

- [ ] Creates a case and lands on its routing explanation
- [ ] The S3 escalation shows its reasons
- [ ] Edits an agent, including the message when someone else changed it
- [ ] Each screen loads with data
- [ ] One npm script, documented in the README, against `docker compose up`
- [ ] Each test was seen failing once

### #55 Re-route when agent leaves mid-shift
Parent: #4 | P2 | M | 0.6 h | Below line

Re-route open cases when their owner goes off shift or on time off.

- [ ] A re-route appends a new decision with trigger `REROUTE` (DL-10)
- [ ] The current owner query returns the new owner
- [ ] Tests cover an owner whose time off starts mid-shift

### #56 Auth and roles
Parent: #5 | P2 | M | 0.6 h | Below line

Sign-in and roles for managers and agents.

- [ ] Only managers can edit agents and time off
- [ ] Every API route checks the caller's role
- [ ] No credentials committed

### #57 OpenAPI docs
Parent: #5 | P2 | XS | 0.1 h | Below line

Generated OpenAPI spec for the API.

- [ ] Spec generated from the zod schemas
- [ ] Served by the API and linked from the README
- [ ] Covers every endpoint and the error shape

### #58 Test: current owner is empty after a later escalation
Parent: #5 | P1 | XS | 0.1 h | Above line

Prove the current-owner query handles `argMax` skipping NULLs (see `docs/data-model.md`).

- [ ] Integration test against ClickHouse: an `ASSIGNED` decision followed by an `ESCALATED` decision for the same case
- [ ] The current owner query returns an empty owner and outcome `ESCALATED`, not the earlier winner
- [ ] The query uses `argMax(tuple(winner_agent_id), (decided_at, recorded_at)).1`

### #59 Clear a data flag when its field is edited
Parent: #5 | P1 | XS | 0.1 h | Above line

A data flag set by the importer is cleared once a manager changes the field it is about (DL-31).

- [ ] Changing an agent's time zone, severities or skills clears `TIME_ZONE_UNCONFIRMED`, `NO_SEVERITIES` or `PROFICIENCY_CLAMPED`
- [ ] Deleting the time-off entry the importer swapped clears `TIME_OFF_DATES_SWAPPED` on the agent
- [ ] The flag stays while the agent has another swapped entry, and deleting the last two at the same moment still clears it
- [ ] An edit that leaves the field unchanged keeps its flag, and the API never sets a flag

### #60 Re-send missing notifications on startup
Parent: #5 | P1 | XS | 0.1 h | Above line

A crash between storing a decision and storing its notification must not lose the notification (DL-32).

- [ ] On startup, every decision marked `notified` that has no stored notification is sent and stored
- [ ] The notification is rebuilt from the stored decision and keeps the same id, which is in its payload, so a receiver can recognise the repeat
- [ ] A second start re-sends nothing

### #61 Startup never stops because of one case
Parent: #5 | P1 | XS | 0.1 h | Above line

One case that cannot be routed must never stop the API from starting (DL-37).

- [ ] On startup, a case whose routing fails is logged with its id and the reason, and the next case is still routed
- [ ] The API starts and the case stays `NOT_ROUTED`; the next start tries it again
- [ ] Covered by a test with a case whose account was deleted

### #62 Confirm action for data flags
Parent: #5 | P2 | XS | 0.1 h | Below line

A manager cannot confirm a flagged value as it is: saving the field unchanged keeps its flag (DL-31). Listed under Limitations in `docs/data-model.md`.

- [ ] An action confirms one data flag on an agent without changing the field
- [ ] The rule is added to the decision log

### #63 Safe retry on case creation
Parent: #5 | P2 | XS | 0.1 h | Below line

If a write after the case row fails, `POST /api/cases` answers 500 although the case is stored, and a second try creates a second case. Listed under Limitations in `docs/data-model.md`.

- [ ] Once the case row is stored the API answers 201 with the case and its state (`NOT_ROUTED` if routing failed)
- [ ] The client does not send the case again
