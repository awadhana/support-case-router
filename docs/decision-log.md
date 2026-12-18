# Decision log

Where the brief is silent, the decision is made here. Code follows this log; if the log is silent, stop and ask.

## Decisions

| ID | Topic | Decision |
|---|---|---|
| DL-01 | Level by criticality | Criticality 0-3 -> L1, 4-5 -> L2. Severity never changes the level. |
| DL-02 | Criticality 0 | Criticality 0 (not specified) routes like 1-3. No separate flag column: `routing_decisions.criticality` stores 0, and the UI shows it as "not specified". |
| DL-03 | "Working now" | Weekly local hours + the agent's IANA zone, evaluated at the case's received time. An overnight shift belongs to the day it starts. |
| DL-04 | Time off | Time off is `[start, end)` in UTC. Date-only rows are whole local days, end inclusive, in the agent's zone. |
| DL-05 | Skill score | Score = mean proficiency over the case's required skills; a missing skill counts as 0. Shown as 0-100%. |
| DL-06 | Zero skill match | An agent with zero skill match stays eligible, is ranked last, and is flagged `NO_SKILL_MATCH`. |
| DL-07 | Tie-break | Fewest assignments in the last 7 days, then least recently assigned, then email A-Z. |
| DL-08 | Fallback | Nobody eligible -> L3 on shift (same filters) -> else `ESCALATED`. Never unassigned. |
| DL-09 | Notifications | Sev-1/2 assignment -> mock webhook to the agent. Every escalation -> escalation channel. Criticality 4-5 escalations are urgent. |
| DL-10 | When routing runs | Routing runs once, at case creation. A re-route appends a new decision. |
| DL-11 | Bad data | Bad data is fixed only in the importer, and listed in `docs/import-report.md`. |
| DL-12 | Time | The engine gets `now` as input. `decided_at` = business time; `recorded_at` = wall clock. |
| DL-13 | Config traceability | Each decision stores a hash of the routing config. |
| DL-14 | EMEA cut-off boundary | "After 15:00" includes 15:00: an EMEA L1 is excluded from a Sev-2 case received at 15:00:00.000 local time or later that day. |
| DL-15 | Working hours boundary | A weekly block is `[start, end)` in local time: 08:00-16:00 means working from 08:00:00 and off from 16:00:00. |
| DL-16 | Exclusion reason codes | `WRONG_LEVEL`, `NOT_WORKING`, `ON_TIME_OFF`, `SEVERITY_NOT_ALLOWED`, `EMEA_L1_SEV2_AFTER_15`, always in that order. An excluded agent gets every code that applies, not only the first. An agent with no severities (D6) is excluded with `SEVERITY_NOT_ALLOWED`. `NO_SKILL_MATCH` is not an exclusion: it marks an eligible agent ranked last (DL-06). |
| DL-17 | Who is in the record | Every agent appears once at stage `PRIMARY`. On fallback, the L3s are checked again and appear a second time at stage `L3_FALLBACK`. |
| DL-18 | 7-day window | "Last 7 days" is `[now - 7 days, now)`. "Least recently assigned" uses the agent's latest assignment at any time; never assigned counts as least recent. |
| DL-19 | Score and ties | Ranking compares the whole-number skill total (sum of proficiencies over the required skills, missing = 0), so a tie is exact and rounding cannot break one. The score shown is total / (5 x required skills), not rounded; only the UI rounds it to a whole percent. |
| DL-20 | Engine boundaries | The engine returns what to notify (`AGENT_WEBHOOK` or `ESCALATION_CHANNEL`, urgent or not) and the routing service sends it. The config hash is worked out by the caller and copied into the record. |
| DL-21 | Versions | An edit or delete writes a new row with `version` = current version + 1. Imported and seeded rows start at 1. |
| DL-22 | Concurrent edits | `PUT` and `DELETE` on agents, accounts and time off must send `expectedVersion`. If the stored version differs, the API returns 409 `VERSION_CONFLICT` with the current version in `details` and writes nothing. The check and the write run under a per-record lock in the API process, so v1 assumes one API instance. |
| DL-23 | Deletes | A delete writes a row with `is_deleted = 1`. Deleted agents leave lists, availability and routing; past decisions keep their name snapshot. |
| DL-24 | Case ids | New cases get `CASE-` plus 6 random characters from `A-Z` and `2-9` (e.g. `CASE-7K2QXM`), checked against existing ids. Seed ids (`S1`, `C01`) stay as they are. |
| DL-25 | Received time | `receivedAt` is optional on a new case and defaults to the server clock. A time more than 5 minutes ahead of the clock is rejected (400 `VALIDATION_FAILED`) unless `ALLOW_FUTURE_CASES=true`, which only `.env.example` sets, so the 2027 scenario week can be replayed locally. |
| DL-26 | Error codes | 400 `VALIDATION_FAILED` (`details`: list of `{ path, message }`), 404 `NOT_FOUND`, 409 `CONFLICT` for a duplicate agent email or account name, 409 `VERSION_CONFLICT` (DL-22). All in `{ error: { code, message, details } }`. |
| DL-27 | Time off input | Either ISO instants with an offset, or whole dates (`YYYY-MM-DD`) read in the agent's zone with the end date included (DL-04). Start must be before end. |
| DL-28 | Availability range | One request covers at most 14 days. |
| DL-29 | Mock webhook | Notifications are mocked in-process, with no network call. The row is stored with `status = 'MOCKED'` and a JSON payload holding the case, the agent, the urgent flag and the summary. |
| DL-30 | Routing config | The config is canonical JSON (sorted keys), currently `{"emeaL1Sev2CutoffMinute":900}`. Its hash is SHA-256 hex, and it is written to `routing_configs` at startup. |
| DL-31 | Clearing data flags | An importer flag is cleared when a manager changes the field it is about: the time zone clears `TIME_ZONE_UNCONFIRMED`, the severities clear `NO_SEVERITIES` and the skills clear `PROFICIENCY_CLAMPED`. Time off has no edit, so deleting the entry the importer swapped clears `TIME_OFF_DATES_SWAPPED` (the agent row gets version + 1). That entry is the one whose raw end is before its raw start, and the flag stays while the agent has another one. The flag is cleared before the entry is deleted, so a delete that fails can be sent again. Saving a field unchanged keeps its flag (a zone name in another letter case counts as unchanged), and the API never sets a flag. |
| DL-32 | Missing notifications | On startup, before routing unrouted cases, the API sends the notification for every decision marked `notified` that has none stored (the API stopped between the two writes, or the second one failed). It is rebuilt from the stored decision with the DL-09 rule and keeps the same notification id. Delivery is therefore at least once: a receiver can get a notification twice. Every message carries its notification id in the payload, next to the DL-29 fields, so the receiver can recognise the repeat. |
| DL-33 | Unrouted cases | A case with no stored decision shows as `NOT_ROUTED`. It is routed at the next API start, as a first decision (trigger `CREATED`), not a re-route. There is no retry action in the UI. |
| DL-34 | Analytics range | `from` and `to` are required ISO instants with an offset, and `to` must be after `from`. A decision counts when `from` <= `decided_at` < `to`, where `decided_at` is the business time (DL-12). There is no default range and no maximum length, because the answer does not grow with the range. DL-28 stays for availability only. |
| DL-35 | Load per agent (Q1) | An assignment is a stored decision with outcome `ASSIGNED`, counted for the agent who won it, so a re-routed case counts once per decision. Q1 lists every agent who is not deleted (DL-23) with their assignments and Sev-1/2 assignments, 0 included, with name, level and region from the profile as it is now. The answer also carries totals for the range (decisions, assigned, Sev-1/2 assigned, escalated), so an assignment to an agent deleted later and the number of escalations are still visible. |
| DL-36 | Exclusion reasons (Q2) | Q2 counts an exclusion only where the agent was checked at their own level: the case's level at stage `PRIMARY`, and L3 at stage `L3_FALLBACK` (DL-08, DL-17). These are the candidate rows without `WRONG_LEVEL`. An agent with two codes counts under both, so the counts overlap, and an exclusion does not mean the case went unassigned. Agents count as recorded, even if deleted later. Candidates whose decision was never stored do not count. Only codes that occurred are returned. |
| DL-37 | Startup and unroutable cases | One case never stops the API from starting. If routing a case fails at startup, the API logs the case and the reason, leaves it `NOT_ROUTED`, goes on with the next case and starts. The next start tries again. |
| DL-38 | UI conventions | One set of design tokens (Inter, four text sizes, 4 px spacing steps, neutral greys, one blue accent, green, amber and red for status) in `apps/web/src/index.css`. Colour never carries meaning alone: severity, level, outcome and criticality are always written as text, and criticality 0 reads "Not specified" (DL-02). Loading shows a skeleton, an empty state says what to do next, an error shows the API's message with Try again, a save is confirmed by a toast, form errors sit under their field, and a delete asks first. Times are shown in UTC and labelled "UTC", unless a screen shows an agent's local time and names the zone. Cases is the home page, and New case is in the sidebar on every screen. |
| DL-39 | New case form | The form reads its skills from `GET /api/skills`, which returns the catalogue, so the list exists once. The received time is optional and entered in UTC; empty means the server clock (DL-25). After a save the screen goes straight to the routing explanation. |
| DL-40 | Explanation screen | The screen shows the latest decision: the stored summary sentence first, then four steps (criticality, level, filters, winner or escalation), then the agents. Each agent is listed once: with the L3 check when there was one (DL-17), else the first check. The filter counts include only agents checked at their own level, as in Q2 (DL-36). Excluded agents are collapsed, with every reason code (DL-16) in plain words. Earlier decisions are listed by their summary. |
| DL-41 | Agents screen | "On shift now" is read from `GET /api/availability` for the current minute, so the working-hours and time-off rules (DL-03, DL-04) stay on the server; the agent's local clock time is shown next to it. Filters are sent to the API and kept in the URL. Create, edit and delete happen in a side panel. A version conflict (DL-22) keeps what was typed, says nothing was overwritten, and offers to load the latest version. Each importer flag (DL-31) shows a short name and what to do about it. |
| DL-42 | Availability screen | One week, Monday to Sunday in UTC, opening on the scenario week (2027-03-15) with buttons for this week and the weeks around it; the week is kept in the URL. The axis is UTC as the shared reference, and each agent's local hours and zone are written under the name. Working blocks and time off come from `GET /api/availability`. Time off is striped and labelled with its note, so it does not rely on colour, and each row has the same facts as text for screen readers. The now line shows only on the current week. Time off is added as whole local days (DL-27) and removed after a confirm. |
| DL-43 | Manager view | Opens on the scenario week, with a first and a last day in UTC, both included and kept in the URL; the last day is sent to the API as the next midnight (DL-34). Totals are tiles, load per agent (Q1) and exclusion reasons (Q2) are bars drawn in CSS with every number written next to its bar, so no chart library is needed and the text is the alternative. Reasons use the same wording as the explanation screen. |
| DL-44 | End-to-end tests | `npm run test:e2e` runs four Playwright journeys against the stack from `docker compose up`, one at a time because they share the database. The agent journey creates its own agent and deletes it again. The case journey leaves one case behind per run, because cases are append-only; it uses the current time, so the scenario week keeps its numbers. They are not part of `npm test` and do not run in CI (#13 is below the line). |
| DL-45 | Scenario results | S1 to S5 are in the seed and are routed at the first start, so the app has them without any step. `npm run scenarios` also sends each one to `POST /api/cases` with its own received time, in arrival order, reads the explanation back and writes `docs/scenario-results.md`. It fails if a posted case does not get the same outcome and owner as its seeded twin. The posted cases get `CASE-` ids (DL-24) and stay until the volumes are wiped, so the published results come from a fresh stack that is wiped again afterwards. |
| DL-46 | API down | When the API cannot be reached, a screen shows its error state within a few seconds. The web proxy gives up connecting after 2 s and answers 502 or 504, the client shows "The server could not be reached" for those without a retry, and any request is abandoned after 8 s. The web container has a healthcheck, so `docker compose up --wait` and `docker compose ps` report all three services. |
| DL-47 | Escalation rate (Q3) | Q3 groups cases by the account's criticality at decision time and the UTC hour the case was received. A case counts once, by its latest decision. The rate is escalated cases divided by all cases in that cell, and cells with no case are left out. The manager view shows it as a table, with criticality 0 as "not specified". |
| DL-48 | Accessibility scan | The end-to-end tests scan every screen and the open panels with axe-core: WCAG 2.1 A and AA plus axe's best practices, and any violation fails the run. The scan is automated only: three colour-contrast checks on the availability timeline come back as "needs review", because the text sits on a striped background, and are not counted. |
| DL-49 | Checks before a push | `npm run check` runs build, typecheck, lint, format check and unit tests in that order and stops at the first failure. There is no CI on GitHub: GitHub Actions is unavailable on this account, so the same checks run locally with one command. The integration and end-to-end tests need the running stack and have their own commands. |
| DL-50 | Case search | The Cases screen has a search box (#64), kept in the URL as `q` like the outcome and severity filters. It matches any part of the case id, the account name, the title and what the Owner column shows (the owner's name, or "Escalation channel" or "Nobody yet"), ignoring letter case, and works together with the filters. It runs in the browser over the list the screen already has, so the API is unchanged. |

## Data issues

| ID | Issue | Fix |
|---|---|---|
| D1 | Dev Raman's email is mixed case (`Dev.Raman@Example.com`). | Lower-case all emails. |
| D2 | Dev's time off runs 2027-03-19 to 2027-03-15 (reversed). | Swap to 2027-03-15 to 2027-03-19, flagged `TIME_OFF_DATES_SWAPPED` on Dev's profile (time off has no flags column). |
| D3 | Carla's skill `kafka` is not in the catalogue. | Map to `kafka-integration`. |
| D4 | Arjun's `security-access:6` is outside the 1-5 scale. | Clamp to 5, flagged `PROFICIENCY_CLAMPED`. |
| D5 | Sofia's time zone is `CET`, not an IANA city zone. | Use `Europe/Berlin` (same rules as CET), flagged `TIME_ZONE_UNCONFIRMED` until her manager confirms her city. |
| D6 | Tunde has no severities. | Never eligible (excluded with `SEVERITY_NOT_ALLOWED`, DL-16), flagged `NO_SEVERITIES` on his profile. |
| D7 | Date-only leave rows (Ada, Mei, Dev). | Per DL-04. |
| D8 | Omar's dentist times are Europe/Berlin local time. | Store as UTC. |
| D9 | Liam works 22:00-06:00 (overnight). | Per DL-03. |
| D10 | Severities appear as `sev1` and `Sev-1`. | Normalise to integer 1-3. |

Every change is listed row by row in `docs/import-report.md` (DL-11). Only D2, D4, D5 and D6 set a flag on the agent's profile.

**Note on the scenario week (2027-03-15 to 2027-03-19):** US DST starts 2027-03-14, so that week New York is UTC-4, Denver UTC-6 and Los Angeles UTC-7. Europe stays on winter time until 2027-03-28. Sydney is UTC+11.

## Stakeholder requests

| Stakeholder | Request | Decision | Notes |
|---|---|---|---|
| Head of Support | Criticality 5 goes to whoever is online, any level, if no L2 is free. | Push back | Counter-offer: urgent escalation for criticality 4-5. |
| EMEA Support Manager | No Sev-2 to EMEA L1s after 15:00 local time. | Build | Reason code `EMEA_L1_SEV2_AFTER_15`. Applies from 15:00 local inclusive (DL-14). |
| RevOps | Billing cases skip levels and go to the highest billing skill. | Defer | Ignores availability and makes one person a single point of failure. |

## Open questions

Questions I would have asked before building. They were not sent: there was no time for answers before the deadline, so each has an assumption recorded here instead (#14 was cut). An answer that differs changes the entry named in the last column.

| # | Question | Assumption used | Where |
|---|---|---|---|
| Q1 | Should severity ever raise the level? A Sev-1 on a criticality-1 account stays at L1, where most agents can't take Sev-1, so S4 escalates. | No. The level comes from criticality only. | DL-01 |
| Q2 | Criticality 0 means "not specified". Should such an account be routed like a low-criticality one, or held until someone sets it? | Routed like 1 to 3, to L1. | DL-02 |
| Q3 | Liam's hours are 22:00 to 06:00, Monday to Friday. Does Friday's shift run into Saturday morning, and is there no shift on Monday before 06:00? | Yes: an overnight shift belongs to the day it starts. | DL-03, D9 |
| Q4 | Sofia's time zone is `CET`. Which city is she in? | `Europe/Berlin`, flagged until her manager confirms. | D5 |
| Q5 | Time off given as dates only: are these whole days in the agent's own time zone, and is the last day included? | Yes to both. | DL-04, D7 |
| Q6 | Tunde has no severities. Does he take no cases, or is the data missing? | He takes no cases, and his profile is flagged. | D6 |
| Q7 | If no eligible agent has any of the required skills, should the case go to someone anyway or be escalated? | It is assigned, with the agent marked as having no skill match. | DL-06 |
| Q8 | Does "load" in the tie-break mean cases assigned recently, or open cases held now? | Assignments in the last 7 days. There is no case status in v1. | DL-07 |
| Q9 | When the fallback checks L3 agents, do the shift, time-off and severity filters still apply? | Yes, the same filters. | DL-08 |
| Q10 | Does "after 15:00" for EMEA L1s include 15:00 exactly, and is it the agent's local time? | Yes to both. | DL-14 |
| Q11 | Arjun's skill level 6 and Dev's reversed time-off dates: typing mistakes, or do they mean something? | Typing mistakes: 6 becomes 5 and the dates are swapped, both flagged. | D2, D4 |
| Q12 | Should a case be routed again when its owner goes on time off or is edited? | No. Routing runs once, at creation. | DL-10 |
