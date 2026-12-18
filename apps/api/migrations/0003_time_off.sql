-- #15 Versioned table: time off as [starts_at, ends_at) in UTC (DL-04), raw values kept for traceability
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
ORDER BY (agent_id, time_off_id)
