# ClickHouse data model

ClickHouse is the only database (see `CLAUDE.md`). It is built for analytics, not row-level updates, so the model splits data into two kinds of tables:

| Kind | Tables | Engine | How it changes | How current state is read |
|---|---|---|---|---|
| Versioned (reference data) | `agents`, `skills`, `time_off`, `accounts` | `ReplacingMergeTree(version, is_deleted)` | Every create, edit or delete inserts a whole new row with a higher `version`. A delete is a row with `is_deleted = 1`. | `SELECT ... FINAL` returns only the newest version per ordering key and hides deleted keys. |
| Append-only (facts) | `cases`, `routing_decisions`, `routing_candidates`, `notifications` | `MergeTree`, `PARTITION BY toYYYYMM(...)`, insert deduplication on | Insert only. Never `ALTER UPDATE` / `ALTER DELETE`. A re-route appends a new decision (DL-10). | Aggregate over history, for example `argMax` for the latest decision. |
| Lookup (write-once) | `routing_configs`, `data_imports` | `ReplacingMergeTree` | A config is written once, keyed by its hash. Writing the same config again is harmless. | `SELECT ... FINAL` by `rules_hash`. |

All instants are `DateTime64(3, 'UTC')`. Local times are derived with Luxon and the agent's IANA zone, never stored as the source of truth (DL-03, DL-04). `version` is a `UInt64` set by the API on every write to the current version + 1 (DL-21), so a later write always wins. Closed sets of values use `Enum8`, yes/no columns use `Bool`, except `is_deleted`, which ClickHouse requires to be `UInt8`.

## Versioned tables

### agents

One row per agent profile version. Skills, severities and weekly hours live inside the row.

```sql
CREATE TABLE IF NOT EXISTS agents
(
    agent_id      UUID,
    email         String,
    name          String,
    level         Enum8('L1' = 1, 'L2' = 2, 'L3' = 3),
    region        LowCardinality(String),
    time_zone     LowCardinality(String),
    severities    Array(UInt8),
    skills        Map(LowCardinality(String), UInt8),
    weekly_hours  Array(Tuple(weekday UInt8, start_minute UInt16, end_minute UInt16)),
    data_flags    Array(LowCardinality(String)),
    updated_at    DateTime64(3, 'UTC'),
    version       UInt64,
    is_deleted    UInt8 DEFAULT 0
)
ENGINE = ReplacingMergeTree(version, is_deleted)
ORDER BY agent_id;
```

- `email` is stored lower-case (D1).
- `time_zone` is an IANA zone (D5).
- `severities` holds integers 1-3 (D10). An empty array means the agent is never eligible (D6).
- `skills` maps a catalogue skill to proficiency 1-5 (D3, D4).
- `weekly_hours`: `weekday` is ISO (1 = Monday ... 7 = Sunday), minutes are local minutes after midnight. When `end_minute <= start_minute` the shift runs overnight and belongs to the day it starts (DL-03, D9). Liam's shift is stored as `(1, 1320, 360)` ... `(5, 1320, 360)`.
- `data_flags` marks agents whose data the importer had to fix in a way a manager should see: `TIME_OFF_DATES_SWAPPED`, `PROFICIENCY_CLAMPED`, `TIME_ZONE_UNCONFIRMED` and `NO_SEVERITIES` (DL-11). Every change, flagged or not, is in `docs/import-report.md`. Only the importer sets a flag. A flag is cleared when a manager changes the field it is about, or deletes the swapped time-off entry (DL-31).

### skills

```sql
CREATE TABLE IF NOT EXISTS skills
(
    skill       LowCardinality(String),
    label       String,
    updated_at  DateTime64(3, 'UTC'),
    version     UInt64,
    is_deleted  UInt8 DEFAULT 0
)
ENGINE = ReplacingMergeTree(version, is_deleted)
ORDER BY skill;
```

Seeded with the catalogue: `query-performance`, `replication`, `ingestion`, `kafka-integration`, `billing`, `security-access`, `backups`, `upgrades`.

### time_off

```sql
CREATE TABLE IF NOT EXISTS time_off
(
    time_off_id   UUID,
    agent_id      UUID,
    starts_at     DateTime64(3, 'UTC'),
    ends_at       DateTime64(3, 'UTC'),
    source_start  String,
    source_end    String,
    source_zone   LowCardinality(String),
    note          String,
    updated_at    DateTime64(3, 'UTC'),
    version       UInt64,
    is_deleted    UInt8 DEFAULT 0
)
ENGINE = ReplacingMergeTree(version, is_deleted)
ORDER BY (agent_id, time_off_id);
```

- `[starts_at, ends_at)` is half-open, in UTC (DL-04).
- `source_start`, `source_end` and `source_zone` keep the raw values, so a date-only row (D7) or a local-time row (D8) can be traced back to the export. Example: Omar's dentist row keeps `2027-03-17T12:00`, `2027-03-17T17:00`, `Europe/Berlin` and stores `starts_at = 2027-03-17 11:00:00.000`, `ends_at = 2027-03-17 16:00:00.000`. They also show which entry the importer swapped (D2): its `source_end` is before its `source_start` (DL-31).

### accounts

```sql
CREATE TABLE IF NOT EXISTS accounts
(
    account_id   UUID,
    name         String,
    criticality  UInt8,
    region       LowCardinality(String),
    updated_at   DateTime64(3, 'UTC'),
    version      UInt64,
    is_deleted   UInt8 DEFAULT 0
)
ENGINE = ReplacingMergeTree(version, is_deleted)
ORDER BY account_id;
```

`criticality` is 0-5. 0 means not specified and routes like 1-3 (DL-02).

## Append-only tables

### cases

```sql
CREATE TABLE IF NOT EXISTS cases
(
    case_id          String,
    account_id       UUID,
    title            String,
    severity         UInt8,
    required_skills  Array(LowCardinality(String)),
    received_at      DateTime64(3, 'UTC'),
    created_at       DateTime64(3, 'UTC')
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(received_at)
ORDER BY (received_at, case_id)
SETTINGS non_replicated_deduplication_window = 1000;
```

`case_id` is readable (`S1` ... `S5` for the brief's scenarios). `received_at` is business time and is the `now` passed to the routing engine; `created_at` is the wall clock at insert (DL-12).

### routing_decisions

One row per routing run. A re-route appends another row for the same case (DL-10).

```sql
CREATE TABLE IF NOT EXISTS routing_decisions
(
    decision_id      UUID,
    case_id          String,
    decided_at       DateTime64(3, 'UTC'),
    recorded_at      DateTime64(3, 'UTC'),
    trigger          Enum8('CREATED' = 1, 'REROUTE' = 2),
    account_id       UUID,
    criticality      UInt8,
    severity         UInt8,
    target_level     Enum8('L1' = 1, 'L2' = 2, 'L3' = 3),
    outcome          Enum8('ASSIGNED' = 1, 'ESCALATED' = 2),
    stage            Enum8('PRIMARY' = 1, 'L3_FALLBACK' = 2, 'NONE' = 3),
    winner_agent_id  Nullable(UUID),
    summary          String,
    notified         Bool,
    rules_hash       String
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(decided_at)
ORDER BY (case_id, decided_at)
SETTINGS non_replicated_deduplication_window = 1000;
```

- `decided_at` is business time (the case's received time), `recorded_at` is the wall clock (DL-12).
- `criticality`, `severity` and `target_level` are copied from the case and account at decision time, so the record still explains itself after the account is edited. `criticality = 0` means "not specified" and is shown that way in the UI, so no separate flag column is needed (DL-02).
- `stage = NONE` with `outcome = ESCALATED` means nobody at the target level or L3 was eligible (DL-08). `winner_agent_id` is then `NULL`.
- `rules_hash` is a SHA-256 hash of the routing config used (DL-13). The config itself is in `routing_configs`, so an old decision can be explained with the rules that were live at the time.

### routing_candidates

One row per agent considered in a decision, eligible or not. This is the "why" behind every decision (brief rule 8).

```sql
CREATE TABLE IF NOT EXISTS routing_candidates
(
    decision_id        UUID,
    case_id            String,
    decided_at         DateTime64(3, 'UTC'),
    agent_id           UUID,
    agent_name         String,
    stage              Enum8('PRIMARY' = 1, 'L3_FALLBACK' = 2),
    target_level       Enum8('L1' = 1, 'L2' = 2, 'L3' = 3),
    local_time         String,
    eligible           Bool,
    exclusion_reasons  Array(LowCardinality(String)),
    score              Float32,
    skill_breakdown    Map(LowCardinality(String), UInt8),
    assignments_7d     UInt32,
    last_assigned_at   Nullable(DateTime64(3, 'UTC')),
    rank               Nullable(UInt8),
    won                Bool,
    INDEX idx_case_id case_id TYPE bloom_filter GRANULARITY 1
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(decided_at)
ORDER BY (agent_id, decided_at)
SETTINGS non_replicated_deduplication_window = 1000;
```

- `agent_name` is a snapshot, so the explanation still reads correctly after the agent is renamed or deleted.
- `local_time` is the agent's local wall time at `decided_at`, for display, for example `Mon 2027-03-15 08:30 America/Denver`.
- `exclusion_reasons` holds every code that applies, in this order: `WRONG_LEVEL`, `NOT_WORKING`, `ON_TIME_OFF`, `SEVERITY_NOT_ALLOWED`, `EMEA_L1_SEV2_AFTER_15` (DL-16). Empty when `eligible` is true.
- `score` is the mean proficiency over the case's required skills divided by 5, missing skills counting 0, so 0-1 (DL-05). It is not rounded; the UI shows it as a whole percent. Ranking uses the whole-number total, the sum of `skill_breakdown`, so ties are exact (DL-19).
- `skill_breakdown` maps each required skill to the agent's proficiency (0 when missing). An eligible candidate with `score = 0` is the `NO_SKILL_MATCH` case (DL-06), so it needs no extra column, the same approach as DL-02.
- `assignments_7d` and `last_assigned_at` are the tie-break inputs the engine saw (DL-07). With them stored, "why was this agent ranked second" can be answered from the record alone, as brief rule 8 asks.
- `rank` is set only for eligible agents. `won` is true on exactly one row per assigned decision.
- The bloom filter index on `case_id` exists because the table is sorted by `agent_id`, so "all candidates for this case" (the explanation screen) cannot use the primary key, and the index lets ClickHouse skip granules that cannot contain that case instead of scanning them all.

### notifications

```sql
CREATE TABLE IF NOT EXISTS notifications
(
    notification_id  UUID,
    decision_id      UUID,
    case_id          String,
    sent_at          DateTime64(3, 'UTC'),
    channel          Enum8('AGENT_WEBHOOK' = 1, 'ESCALATION_CHANNEL' = 2),
    agent_id         Nullable(UUID),
    urgent           Bool,
    payload          String,
    status           LowCardinality(String)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(sent_at)
ORDER BY (sent_at, case_id)
SETTINGS non_replicated_deduplication_window = 1000;
```

Sev-1/2 assignments write an `AGENT_WEBHOOK` row. Every escalation writes an `ESCALATION_CHANNEL` row, with `urgent = true` for criticality 4-5 (DL-09). The webhook is mocked, and `status` records the mock's response. `payload` is the message as sent, as JSON: the notification id, the case, the agent, the urgent flag and the summary (DL-29, DL-32).

### routing_configs

The routing config each decision was made with, keyed by its hash (DL-13).

```sql
CREATE TABLE IF NOT EXISTS routing_configs
(
    rules_hash   String,
    config       String,
    created_at   DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree
ORDER BY rules_hash;
```

`config` is the canonical JSON the hash was computed from. The API writes it at startup and whenever the config changes, for example when the EMEA cut-off (#46) ships. The same config always has the same hash, so a repeat write merges away.

### data_imports

Completion markers for one-time imports, such as the raw export (#19).

```sql
CREATE TABLE IF NOT EXISTS data_imports
(
    name         String,
    checksum     String,
    rows         UInt32,
    imported_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree
ORDER BY name;
```

The importer writes skills, agents and time off, then the marker last. If it crashes halfway there is no marker, so the next start imports again. Rows have stable ids and `version = 1`, so the repeat replaces them under `FINAL` instead of duplicating them, and can never beat a later edit from the UI.

## Writing a routing decision

ClickHouse has no transaction across tables, so the routing service writes in a fixed order and makes each step safe to retry:

1. `routing_configs`, if the hash is new.
2. `cases`, one row.
3. `routing_candidates`, one insert holding every candidate.
4. `routing_decisions`, one row.
5. `notifications`, if any.

Each fact insert is sent with `insert_deduplication_token` set to the case or decision id, and the fact tables keep a deduplication window (`non_replicated_deduplication_window`). A retried insert is dropped instead of creating a duplicate decision.

The decision row is written after its candidates, so it marks a complete routing record. If a step before it fails, the API returns an error and the case is left without a decision. The API routes those cases at its next start, which finds them with the query below. The case list reads the latest decision per case with a left join and shows a case that has none as `NOT_ROUTED` (DL-33), so a case is never silently unassigned (brief rule 6).

```sql
SELECT c.case_id, c.received_at
FROM cases AS c
LEFT ANTI JOIN (SELECT DISTINCT case_id FROM routing_decisions) AS d ON d.case_id = c.case_id
ORDER BY c.received_at
```

Notifications are sent and stored after the decision (step 5). If the API stops between steps 4 and 5, or step 5 fails, the decision says `notified` but nothing is stored as sent. On startup the API finds those decisions with the query below and sends them (DL-32). Each notification is rebuilt from the decision row with the same rule (DL-09), with the agent's name taken from the winning candidate row. It keeps the same `notification_id`, which is also in the payload, so delivery is at least once: a receiver may get one twice and can recognise the repeat by that id.

```sql
SELECT
    d.decision_id, d.case_id, d.criticality, d.severity,
    d.winner_agent_id, w.agent_name AS winner_name, d.summary
FROM routing_decisions AS d
LEFT ANY JOIN (SELECT decision_id, agent_name FROM routing_candidates WHERE won) AS w
  ON w.decision_id = d.decision_id
WHERE d.notified
  AND d.decision_id NOT IN (SELECT decision_id FROM notifications)
ORDER BY d.decided_at, d.recorded_at, d.decision_id
```

It runs with `join_use_nulls = 1`, so an escalation has `NULL` for its winner's name, and `ANY` returns each decision once. It runs once per start and reads all three tables in full, which is fine at this size.

## Why it is modelled this way

**One row per agent profile.** Skills, severities and weekly hours are arrays and a map inside the `agents` row, not separate tables. ClickHouse has no multi-table transactions, but one `INSERT` of one row is atomic. Saving a profile is therefore a single insert of the whole new version, and a reader never sees new skills with old hours. Time off is the exception, because it has its own lifecycle (added and removed independently) and is naturally many rows per agent.

**FINAL is fine at this size.** `FINAL` merges row versions at read time, which costs more as the table grows. Here the versioned tables hold 10 agents, 8 skills and a handful of accounts and time-off rows, so the cost is negligible, and the result is always correct even before background merges run.

**Two ordering keys for routing history.** A ClickHouse table has one sort order, so each fact table is sorted for the query it serves most:

- `routing_decisions` is ordered by `(case_id, decided_at)`: "what happened to this case" and "who owns it now" read one contiguous range.
- `routing_candidates` is ordered by `(agent_id, decided_at)`: the tie-break (DL-07) asks "what did this agent win recently", which reads one range per agent.

## Queries

All queries live in `apps/api/src/repos` and use `{name:Type}` parameters (see `CLAUDE.md`).

### Current owner of each case

The latest decision wins. Ordering by `(decided_at, recorded_at)` breaks ties when a re-route has the same business time.

```sql
SELECT
    case_id,
    argMax(tuple(winner_agent_id), (decided_at, recorded_at)).1 AS owner_agent_id,
    argMax(outcome, (decided_at, recorded_at))                  AS outcome,
    max(decided_at)                                             AS last_decided_at
FROM routing_decisions
GROUP BY case_id
```

`winner_agent_id` is wrapped in `tuple(...)` on purpose. `argMax` skips `NULL` values, so a plain `argMax(winner_agent_id, ...)` would return the previous owner for a case whose latest decision is `ESCALATED`. A tuple is never `NULL`, so the latest row is always taken.

### 7-day load for the tie-break (DL-07)

```sql
SELECT
    agent_id,
    countIf(decided_at >= {now:DateTime64(3, 'UTC')} - INTERVAL 7 DAY) AS assignments_7d,
    max(decided_at)                                                  AS last_assigned_at
FROM routing_candidates
WHERE won
  AND agent_id IN {agent_ids:Array(UUID)}
  AND decided_at < {now:DateTime64(3, 'UTC')}
GROUP BY agent_id
```

`now` is the case's received time, so replays and tests give the same answer. Agents missing from the result have 0 assignments and were never assigned. The engine receives these numbers as input and stays pure.

### Q1: load per agent (manager view)

`GET /api/analytics/load?from=&to=` (DL-34, DL-35). `from` is included and `to` is not.

```sql
SELECT a.agent_id AS agent_id, a.name AS name, a.level AS level, a.region AS region,
       l.assigned AS assigned, l.sev12_assigned AS sev12_assigned
FROM agents AS a FINAL
LEFT JOIN
(
    SELECT assumeNotNull(winner_agent_id) AS agent_id,
           count() AS assigned,
           countIf(severity <= 2) AS sev12_assigned
    FROM routing_decisions
    WHERE outcome = 'ASSIGNED'
      AND decided_at >= {from:DateTime64(3, 'UTC')}
      AND decided_at <  {to:DateTime64(3, 'UTC')}
    GROUP BY agent_id
) AS l ON l.agent_id = a.agent_id
WHERE a.is_deleted = 0
ORDER BY assigned DESC, name ASC, a.email ASC, a.agent_id ASC
```

It runs with `join_use_nulls = 0`, so an agent with no assignment shows 0 (the join default) and idle agents are visible too. Deleted agents are left out (DL-23). The same request also returns totals for the range, so an assignment to an agent who was deleted later and the number of escalations are still visible:

```sql
SELECT count() AS decisions,
       countIf(outcome = 'ASSIGNED') AS assigned,
       countIf(outcome = 'ASSIGNED' AND severity <= 2) AS sev12_assigned,
       countIf(outcome = 'ESCALATED') AS escalated
FROM routing_decisions
WHERE decided_at >= {from:DateTime64(3, 'UTC')}
  AND decided_at <  {to:DateTime64(3, 'UTC')}
```

### Q2: why agents were excluded

`GET /api/analytics/exclusions?from=&to=` (DL-34, DL-36).

```sql
SELECT arrayJoin(exclusion_reasons) AS reason,
       count() AS exclusions,
       uniqExact(case_id) AS cases,
       uniqExact(agent_id) AS agents
FROM routing_candidates
WHERE NOT eligible
  AND NOT has(exclusion_reasons, 'WRONG_LEVEL')
  AND decided_at >= {from:DateTime64(3, 'UTC')}
  AND decided_at <  {to:DateTime64(3, 'UTC')}
  AND decision_id IN
      (
          SELECT decision_id
          FROM routing_decisions
          WHERE decided_at >= {from:DateTime64(3, 'UTC')}
            AND decided_at <  {to:DateTime64(3, 'UTC')}
      )
GROUP BY reason
ORDER BY exclusions DESC, reason ASC
```

This tells a manager how often shifts, time off, severity permissions or the EMEA cut-off kept an agent of the right level out of a case. Rows with `WRONG_LEVEL` are left out, because every decision has them. An agent with two codes counts under both, and an exclusion does not mean the case went unassigned. The `IN` filter leaves out candidates whose decision was never stored.

### Q3: escalation rate by criticality and hour

`GET /api/analytics/escalations?from=&to=` (DL-34, DL-47).

```sql
SELECT criticality, toHour(decided_at) AS hour,
       count() AS cases,
       countIf(outcome = 'ESCALATED') AS escalated
FROM
(
    SELECT case_id,
           max(d.decided_at) AS decided_at,
           argMax(d.criticality, (d.decided_at, d.recorded_at)) AS criticality,
           argMax(d.outcome, (d.decided_at, d.recorded_at)) AS outcome
    FROM routing_decisions AS d
    GROUP BY case_id
)
WHERE decided_at >= {from:DateTime64(3, 'UTC')}
  AND decided_at <  {to:DateTime64(3, 'UTC')}
GROUP BY criticality, hour
ORDER BY criticality ASC, hour ASC
```

This shows a manager at which hours of the day, and for which accounts, nobody could take a case: a gap in shift cover. A case counts once, by its latest decision, so a case that was assigned and later escalated counts as escalated. The hour is the UTC hour the case was received (`decided_at` is business time, DL-12). The API adds `rate = escalated / cases`, and hours with no case are not returned.

## Limitations

- **One API instance.** Edits are checked against `expectedVersion` and written as current version + 1 under a per-record lock in the API process (DL-21, DL-22). ClickHouse has no compare-and-set, so a second API instance would need a shared lock before concurrent edits are safe again.
- **FINAL at scale.** `FINAL` gets slower as versioned tables grow. At thousands of agents the fix is a scheduled `OPTIMIZE ... FINAL`, or reading current state from a materialised "latest" table.
- **Notifications are retried only at startup.** A notification that could not be stored is sent again at the next API start, not sooner (DL-32). The request that hit the failure gets a 500 although its case is stored and routed. A real webhook would need a background retry with a back-off, and its receiver must ignore a repeated `notificationId`, which every payload carries.
- **A retried first decision can disagree with its candidates.** If the decision write fails, the next start runs the engine again under the same decision id, and ClickHouse drops the new candidates as duplicates. If an agent, time off or the load changed in between, the decision row can name another winner than the stored candidates. A fix gives every attempt its own id and ignores candidates that have no decision.
- **An unrouted case waits for the next start.** There is no retry action in the UI (DL-33). A case that cannot be routed at startup is logged and stays `NOT_ROUTED` (DL-37).
- **Creating a case is not safe to retry.** If a write after the case row fails, `POST /api/cases` answers 500 although the case is stored, and a second try creates a second case (#63).
- **A data flag cannot be confirmed as it is.** Saving a flagged value unchanged keeps its flag (DL-31), so a manager must change the value and change it back (#62).
- **Analytics ranges are pruned by month.** Q1 and Q2 filter on `decided_at`, which is not the first sort column of either fact table, so a range is pruned mainly by the month partition. At this size each query reads the whole month.
- **No case lifecycle.** Cases are routed once at creation (DL-10). There is no status (open, solved), reassignment workflow or SLA tracking in v1, and load counts assignments made, not open cases held.
