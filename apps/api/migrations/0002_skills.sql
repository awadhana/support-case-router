-- #15 Versioned table: the skills catalogue
CREATE TABLE IF NOT EXISTS skills
(
    skill       LowCardinality(String),
    label       String,
    updated_at  DateTime64(3, 'UTC'),
    version     UInt64,
    is_deleted  UInt8 DEFAULT 0
)
ENGINE = ReplacingMergeTree(version, is_deleted)
ORDER BY skill
