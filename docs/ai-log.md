# AI log

How AI tools were used on this project. Attribution lives here, not in commits, PRs, issues or code comments.

## Tools

| Tool | Used for |
|---|---|
| Claude Code, in the Claude desktop app | Almost all of the writing: plans, code, tests, SQL, docs, commits and the board updates through the `gh` CLI. It worked one issue at a time, posted a plan, and waited for my OK. |
| A separate Claude chat | Planning and review. Before each step I talked through what to ask for and what could go wrong. After each step I pasted the result there and asked what was missing. Most of the questions quoted below came out of that chat. |
| Claude Code review runs with several agents | A few times on the API work, to check a plan or a summary against the code before I read it. The last run returned 23 findings, all applied. I stopped these on deadline day to save time. |

I wrote the brief for each step, made the decisions in `docs/decision-log.md`, checked results against numbers I had worked out by hand, and booked my own time on the board.

## Session log

One row per issue. "Kept" means I used the result as it was after reading it and seeing the checks pass.

| Date | Issue | Asked | Kept or changed |
|---|---|---|---|
| 17 Dec | #10 | Board, fields, backlog with estimates and acceptance criteria | Changed. The first estimates added up to 19.4 h for a 6 to 8 h timebox. I had them redone for AI-assisted work and moved tasks below the line. |
| 17 Dec | #11, #12 | Monorepo scaffold, one-command start with Docker Compose | Kept. It added `.gitattributes` for LF line endings without being asked, which I kept. |
| 17 Dec | #15, #16 | ClickHouse tables, versioned and append-only | Changed. See worked example 1. The review also added insert deduplication and a `routing_configs` table. |
| 17 Dec | #17 | Migration runner | Changed. See worked example 2. |
| 17 Dec | #58 | A test that proves the current-owner query | Kept. I added this task myself after the query bug. |
| 17 Dec | #18 | Raw export copied exactly, mistakes included | Kept, after it showed me the lines with each known mistake. |
| 17 Dec | #19 | Importer that fixes D1 to D10 and writes a report | Changed. See worked example 3. |
| 17 Dec | #20 | Accounts and 15 cases for the scenario week | Kept. Took twice the estimate because I checked every case by hand. |
| 17 Dec | #21 to #26, #46 | Routing engine, one commit per rule, tests with each | Changed the summary wording once ("a skill match of 80%"). |
| 17 Dec | #27 | Golden tests for S1 to S5 | Changed. A deliberate break showed one test was too weak. See "Where I did not trust the output". |
| 17 Dec | #28 to #33 | API: agents, time off, accounts, cases, routing service, notifications, explanation | Kept, after questioning one live result. See "Where I did not trust the output". |
| 17 Dec | #59, #60 | Clear a data flag on edit; re-send lost notifications at startup | Kept. Both came from my review of the API. |
| 18 Dec | #61 | Startup must not stop because of one case | Kept. I asked for it after reading how startup handled a case it could not route. |
| 18 Dec | #35, #36 | Analytics: load per agent, exclusion reasons | Kept, with lean tests at my request. |
| 18 Dec | #38 | UI foundation: layout, tokens, shared components | Changed. I asked for a sidebar, Inter, skeletons, toasts and a keyboard-only focus ring. |
| 18 Dec | #41, #42 | Case queue, new case form, routing explanation | Changed the wording of reasons, skill names and the date format after using the screens. |
| 18 Dec | #39, #40, #43 | Agents, availability, manager view | Changed how whole-day time off is shown. Checked the numbers against my own. |
| 18 Dec | #54 | End-to-end tests with Playwright | Kept. Moved above the line by me. Each test was shown failing once. |
| 18 Dec | #48, #49 | README, clean-clone test, scenario results | Changed. The clean clone found four gaps in the README. |
| 18 Dec | #50, #51, #52 | Notion page, this log, the retro and the design note | Drafted by Claude from the board and the session history, then edited by me. |

## Worked examples

### 1. The current-owner query

**Prompt (mine, in the data model brief):** "Include queries: current owner = argMax(winner_agent_id, (decided_at, recorded_at))."

**Result:** Claude wrote the query differently and said why: "ClickHouse's argMax skips NULLs, so an escalated case would show its previous owner." It wrapped the winner in a tuple so a NULL winner counts.

**What I did:** I kept its version, because my query was wrong: a case that was assigned and later escalated would still show its old owner. I did not take the claim on trust either. I added task #58, a test that inserts an assigned decision and then an escalated one for the same case and expects no owner. On real rows the plain `argMax` returned the old owner and the tuple version returned none.

### 2. The migration runner

**Prompt (mine, on its plan):** "Splitting on ';' at line end: what if a string or default contains one? Would one statement per file be simpler? If a test crashes halfway, is the test database still dropped? Could the checksum differ between my Windows checkout and the container because of line endings?"

**Result:** The plan changed on all three points. The splitter was dropped for one statement per file, and a test checks that ClickHouse rejects a file with two. Test databases are named with a timestamp, and the next run drops any older than an hour. Line endings are normalised to LF before the checksum is taken, with a unit test, and the checksums on Windows match the ones recorded in the container.

**What I kept or changed:** I kept all three changes. The first plan would have worked on the files we had, and failed later on the first `;` inside a string or the first Windows checkout.

### 3. The half-finished import

**Prompt (mine, on its plan):** "If the import crashes after writing agents but before time off, the agents-empty check skips the rest forever. How do you handle a half-finished import?"

**Result:** Claude agreed the check was wrong and replaced it with a completion marker in a new `data_imports` table, written last. Without the marker the next start runs the import again, and stable ids with `version = 1` mean the repeat replaces rows instead of duplicating them. An integration test crashes the import after the agents and checks that the next run ends with 10 agents and 4 time-off rows.

**What I kept or changed:** I kept the fix. The original plan would have left the system with agents and no time off after one bad start, with nothing to show it.

## Where I did not trust the output

- **The Granite Payments case.** Claude reported that a live Sev-1 case for Granite Payments was assigned to Carla Mendes. At that hour Carla was off shift in Los Angeles, so Mei should have got it through the L3 fallback. I asked which received time it had used. It had sent an explicit time in the scenario week and had not said so. It then ran both: with the scenario time Carla wins, with the server clock Mei wins through the fallback. The system was right and the report was incomplete.
- **A golden test that could not fail.** I asked for a deliberate break: read Denver as a fixed UTC-7 and show S1 failing. At first S1 still passed, because Liam wins either way and nothing checked Ben. The test was strengthened to check that Ben is on shift at 08:30 Denver time and ranked second, and then the break failed it. I now ask for a deliberate break on anything that matters.
- **"CET" passing validation.** Sofia's time zone in the export is `CET`. The date library accepts it as valid, because it is an old alias in the time zone database, so a check of "is this a valid zone" would have let it through. The importer now requires a city zone, maps `CET` to `Europe/Berlin`, and flags the profile until her manager confirms the city.
- **My own query.** Worked example 1: the wrong line was mine, and the tool caught it. I verify in both directions.
- **The README.** It read well and was wrong in four places. Following it word for word from a fresh clone showed that it quoted the wrong health answer, did not list Git, guessed "about two minutes" for the first start, and gave no exact command for running the end-to-end tests with an installed browser.
- **Hours.** Early on Claude booked its own working time as my Actual hours. I corrected it and wrote the rule into `CLAUDE.md`: Actual is my real time including review.

## Independent review before submitting

When everything above the line was done, the repo, the board and the running app got one more review from outside the build session, so it could not rely on what the builder remembered. It found things the build session had reported as finished:

- **The README said all three services report healthy.** Only two had a healthcheck. The web container now has one.
- **With the API stopped, a screen showed a spinner for about half a minute** before its error state. The proxy waited 14 seconds to connect and the client asked twice. It now gives up after 2 seconds and the error shows at once.
- **The agents table cut off its last columns** at a common laptop width. Long values now wrap inside their column.
- **The board did not match the retro.** Tasks the retro called cut were still in Backlog, epics were open, acceptance criteria on closed issues were not ticked, and the stakeholder tickets had no reply.
- **The repo had no description.**

Every point was fixed and checked on the running stack. The lesson is the same as with the README: a builder's "done" is a claim, and a reader who starts from nothing finds what the builder no longer sees.

## How I checked AI code

- **Plan first.** No file changed before I had read a plan and said yes. Most of the problems above were caught at that point, which is the cheapest place to catch them.
- **Rules in the repo.** `CLAUDE.md` holds the working agreement and the architecture rules, and `docs/decision-log.md` holds every product decision. If the log was silent, Claude had to stop and ask.
- **Tests that fail first.** Tests were written before the code and shown failing on their own assertion. For tests that pass against an empty answer, I asked for a deliberate break of the finished code.
- **Hand-worked numbers.** I worked out the five scenarios, the fifteen seed cases and the manager view numbers myself and compared them with what the system returned.
- **The real stack, not only tests.** After each API step I asked for output from the running stack after a clean `docker compose down -v` and `up --build`.
- **Every commit.** Claude showed me `git status` and the exact files before each commit and staged files by name. It skipped that once, on a one-file test commit, and said so.
- **A second reader.** I pasted plans and results into the separate Claude chat and asked what could go wrong. Its questions are the prompts in the worked examples.
- **A clean clone at the end.** A fresh folder, wiped volumes, the README followed word for word, then all tests: 184 unit, 76 integration and 4 end-to-end.
