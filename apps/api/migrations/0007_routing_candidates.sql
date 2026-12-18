-- #16 Append-only fact table: one row per agent considered in a decision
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
SETTINGS non_replicated_deduplication_window = 1000
