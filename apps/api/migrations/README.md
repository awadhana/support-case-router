# Migrations

Applied in order by the API on start (`apps/api/src/migrations/runner.ts`) and recorded in `schema_migrations`.

- File name: `NNNN_name.sql`, for example `0010_add_escalation_index.sql`.
- One statement per file. ClickHouse rejects more than one, so a mistake fails loudly.
- Use `IF NOT EXISTS` so a half-applied run can simply be re-run.
- Never edit a file that has been applied. Its checksum is stored, and the API refuses to start if it changes. Add a new file instead.
- Line endings are normalised before hashing, so Windows and Linux checkouts give the same checksum.
