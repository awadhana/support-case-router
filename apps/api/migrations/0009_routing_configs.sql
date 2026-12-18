-- #16 Write-once lookup: the routing config behind each rules_hash (DL-13)
CREATE TABLE IF NOT EXISTS routing_configs
(
    rules_hash   String,
    config       String,
    created_at   DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree
ORDER BY rules_hash
