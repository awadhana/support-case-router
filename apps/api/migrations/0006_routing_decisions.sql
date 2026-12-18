-- #16 Append-only fact table: one row per routing run, a re-route appends (DL-10)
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
SETTINGS non_replicated_deduplication_window = 1000
