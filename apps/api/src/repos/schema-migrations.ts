import type { ClickHouseClient } from '@clickhouse/client';
import type { AppliedMigration, MigrationStore } from '../migrations/runner.js';

export function schemaMigrationsRepo(client: ClickHouseClient): MigrationStore {
  return {
    async ensureTable() {
      await client.command({
        query: `
          CREATE TABLE IF NOT EXISTS schema_migrations
          (
              version     UInt32,
              name        String,
              checksum    String,
              applied_at  DateTime64(3, 'UTC') DEFAULT now64(3)
          )
          ENGINE = MergeTree
          ORDER BY version`,
      });
    },

    async applied() {
      const result = await client.query({
        query: 'SELECT version, name, checksum FROM schema_migrations ORDER BY version',
        format: 'JSONEachRow',
      });
      return result.json<AppliedMigration>();
    },

    async execute(sql) {
      await client.command({ query: sql });
    },

    async record(migration) {
      await client.insert({
        table: 'schema_migrations',
        values: [migration],
        format: 'JSONEachRow',
      });
    },
  };
}
