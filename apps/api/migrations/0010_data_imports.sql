-- #19 Completion markers for one-time data imports, written last so a crashed import re-runs
CREATE TABLE IF NOT EXISTS data_imports
(
    name         String,
    checksum     String,
    rows         UInt32,
    imported_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree
ORDER BY name
