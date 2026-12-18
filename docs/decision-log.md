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

## Data issues

| ID | Issue | Fix |
|---|---|---|
| D1 | Dev Raman's email is mixed case (`Dev.Raman@Example.com`). | Lower-case all emails. |
| D2 | Dev's time off runs 2027-03-19 to 2027-03-15 (reversed). | Swap to 2027-03-15 to 2027-03-19, flagged `TIME_OFF_DATES_SWAPPED` on Dev's profile (time off has no flags column). |
| D3 | Carla's skill `kafka` is not in the catalogue. | Map to `kafka-integration`. |
| D4 | Arjun's `security-access:6` is outside the 1-5 scale. | Clamp to 5, flagged `PROFICIENCY_CLAMPED`. |
| D5 | Sofia's time zone is `CET`, not an IANA city zone. | Use `Europe/Berlin` (same rules as CET), flagged `TIME_ZONE_UNCONFIRMED` until her manager confirms her city. |
| D6 | Tunde has no severities. | Never eligible, flagged `NO_SEVERITIES`. |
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
