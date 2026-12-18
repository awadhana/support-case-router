import type { ClickHouseClient } from '@clickhouse/client';
import type { SeedStore } from '../seed/run.js';
import { importRepo } from './imports.js';

export function seedRepo(client: ClickHouseClient): SeedStore {
  const imports = importRepo(client);
  return {
    isImported: (name) => imports.isImported(name),
    markImported: (name, checksum, rows) => imports.markImported(name, checksum, rows),
    async writeAccounts(rows) {
      await client.insert({ table: 'accounts', values: rows, format: 'JSONEachRow' });
    },
    async writeCases(rows, dedupToken) {
      await client.insert({
        table: 'cases',
        values: rows,
        format: 'JSONEachRow',
        clickhouse_settings: { insert_deduplication_token: dedupToken },
      });
    },
  };
}
