-- #16 Append-only fact table: one row per case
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
SETTINGS non_replicated_deduplication_window = 1000
