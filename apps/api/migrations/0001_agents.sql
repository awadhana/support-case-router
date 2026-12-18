-- #15 Versioned table: one row per agent profile version, read with FINAL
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
ORDER BY agent_id
