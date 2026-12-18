-- #15 Versioned table: customer accounts, criticality 0-5 (0 = not specified, DL-02)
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
ORDER BY account_id
