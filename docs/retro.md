# Retro

Two days, 17 and 18 December 2026. Hours are my real time from start to Done, including review, booked on the [board](https://github.com/users/awadhana/projects/10). I gave Claude a rough total for each group of tasks and it split it by effort, so the per-epic numbers are right and the per-task numbers are approximate.

## Estimate against actual

Above-the-line tasks only.

| Epic | Estimate (h) | Actual (h) | Note |
|---|---|---|---|
| E0 Planning and setup | 0.60 | 2.30 | The board and backlog took 2 h against 0.25 h. |
| E1 ClickHouse data model | 0.35 | 0.20 | |
| E2 Data import and validation | 0.55 | 0.73 | Checking every seed case by hand took twice the estimate. |
| E3 Routing engine | 1.10 | 0.45 | |
| E4 API and routing service | 1.55 | 0.95 | Includes four tasks added after review (#58 to #61). |
| E5 Manager analytics | 0.20 | 0.20 | |
| E6 Frontend | 2.60 | 1.12 | Includes the end-to-end tests, moved above the line. |
| E7 Stakeholder requests | 0.30 | 0.05 | Only the EMEA rule is booked. The two write-ups (0.1 h estimated) were closed as covered by the decision log and the Notion page. |
| E8 Docs and delivery | 1.20 | 0.67 | |
| **Total** | **8.45** | **6.67** | |

The plan was 6 to 8 hours. Building came in under the estimates and planning came in far over, which is the honest shape of AI-assisted work: writing is fast, deciding what to write and checking it is where the time goes.

## Pulled back after the core was done

Everything above the line was done, checked from a clean clone and pushed with time left before the deadline. I used that time on tasks from the cut list, one at a time, because each makes the delivered work easier to trust and none changes how routing behaves.

| Item | Estimate (h) | Why it was worth pulling back |
|---|---|---|
| #37 Escalation rate by criticality and hour | 0.10 | It answers the question the scenarios raise: at which hours, and for which accounts, is nobody available? S3 and S4 show up as the two gaps. |
| #44 Accessibility scan in the end-to-end tests | 0.15 | "Keyboard access and labels" was a claim per screen. Now a scan checks every screen on every run. It found one unnamed table header, which is fixed. |

These two stay below the line on the board, so the totals above are unchanged.

I also pulled back CI (#13) and wrote a GitHub Actions workflow, but GitHub Actions is unavailable on this account, so no run could start. I removed the workflow and moved the task back to Cut. What stayed is `npm run check`, one command that runs the same build, typecheck, lint, format check and unit tests locally.

## What I would change

- **Estimate once, for the way I actually work.** The first backlog added up to 19.4 h. Redoing it cost most of the planning overrun.
- **Start the frontend a day earlier.** It began on deadline day. It went well, but there was no room for a second look at the screens.
- **Book time per task as I go.** Rough totals split afterwards are good enough for a retro and not good enough to learn from.
- **Ask for the deliberate break from the first test.** I only started after one golden test turned out to pass with the bug in place.
- **Run the clean clone earlier.** It found four README gaps in ten minutes. On day one it would also have tested the one-command start for real.

## What I would build next

1. **A background retry** for notifications and unrouted cases, so nothing waits for a restart (#60, #61 and DL-33 are the stopgap).
2. **Re-route when an agent leaves mid-shift** (#55). The data model already stores more than one decision per case.
3. **Case lifecycle:** status, reassignment by hand, and load counted as open cases held instead of assignments made.
4. **Auth and roles** (#56), then a confirm action for data flags (#62) and safe retry on case creation (#63).
5. **CI** (#13) running the unit, integration and end-to-end tests on every push, on an account where GitHub Actions is available.

## Cut list

| Item | Decision | Why |
|---|---|---|
| Head of Support: criticality 5 to whoever is online, any level | Push back | It drops the level rule for the accounts where a wrong owner costs most. Counter-offer, built: when no L2 or L3 is free, the escalation for criticality 4 and 5 is marked urgent. |
| RevOps: billing cases straight to the highest billing skill | Defer | It ignores who is working and makes one person a single point of failure. Worth revisiting with a billing queue and at least two people in it. |
| EMEA manager: no Sev-2 to EMEA L1s after 15:00 local | Built | A small rule with a clear owner and its own reason code. |
| #13 CI | Cut | GitHub Actions unavailable on this account; same checks run locally with one command (`npm run check`). |
| #14 Questions to the recruiter | Cut | Deadline, assumptions recorded instead. The questions are listed as open questions in the decision log. |
| #34 Health and errors as its own task | Cut | Folded into #28. It was part of building the API anyway. |
| #53 Demo script | Cut | The README walk-through covers it. |
| #55 Re-route, #56 Auth, #57 OpenAPI | Cut | Not required for v1. |
| #62 Confirm a data flag, #63 Safe retry on case creation | Cut | Each has a line under Limitations in the data model. |
| Retry button for unrouted cases | Dropped | Startup routes them. One line under Limitations. |
