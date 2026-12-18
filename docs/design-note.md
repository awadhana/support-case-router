# Design note

**The problem.** A support case must reach the right person fast, and when someone asks "why did this go to Carla?" there must be an answer that does not depend on anyone's memory.

**The idea.** Routing is a pure function. It takes the case, the agents, their time off, the recent load and the time, and returns a full decision record: the winner or the escalation, every agent considered, why each was left out, and a one-sentence summary. It reads no clock and no database, so the same input always gives the same answer and the five scenarios from the brief are plain unit tests.

**The rules, in order.**
1. The account's criticality picks the level: 0 to 3 goes to L1, 4 and 5 to L2. Severity never changes the level.
2. Agents at that level are filtered: working now in their own time zone, not on time off, allowed to take this severity, and for EMEA L1s no Sev-2 after 15:00 local.
3. The rest are ranked by skill match, then by fewest assignments in the last 7 days, then by who was assigned longest ago.
4. If nobody is left, the L3s on shift are checked with the same filters. If there is still nobody, the case is escalated, and marked urgent for criticality 4 and 5. A case is never left without an outcome.

**What is stored.** The decision is written at the moment it is made, with a snapshot of what the engine saw: each agent's local time, score, load and reasons. An explanation therefore stays true after an agent is renamed, edited or deleted. A hash of the routing rules is stored with every decision.

**Why ClickHouse looks like this.** ClickHouse is built for appending and reading, not for updating rows. So people and accounts are versioned rows where the latest version wins, and cases, decisions and notifications are append-only facts. Edits carry the version they were based on, so two managers cannot overwrite each other without noticing. The manager view is three plain queries over the fact tables.

**The screens.** Each one answers one question at a glance: who has this case and why, who is working now, who is away this week, how is the load spread. Colour never carries meaning alone, times say their zone, and every list has a loading, an empty and an error state.

**Trade-offs I accepted.**
- One API process. Version checks rely on a lock inside it.
- Routing runs once, when the case is created. There is no reassignment and no case status yet.
- A failed notification or an unrouted case is repaired at the next start, not in the background.
- Notifications are mocks that are stored, not sent.

The full list is under Limitations in `docs/data-model.md`, and every rule above has a numbered entry in `docs/decision-log.md`.
