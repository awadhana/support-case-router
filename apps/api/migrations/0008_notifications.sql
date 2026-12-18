-- #16 Append-only fact table: mocked webhook and escalation channel messages (DL-09)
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
SETTINGS non_replicated_deduplication_window = 1000
