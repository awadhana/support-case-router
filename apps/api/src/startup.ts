import type { ClickHouseClient } from '@clickhouse/client';
import { DateTime } from 'luxon';
import { readRawFiles } from './import/files.js';
import { importRawExport } from './import/run.js';
import { loadMigrations } from './migrations/files.js';
import { migrate } from './migrations/runner.js';
import { importRepo } from './repos/imports.js';
import { schemaMigrationsRepo } from './repos/schema-migrations.js';

/**
 * Runs once after ClickHouse is reachable and before the API accepts requests:
 * migrations, then the one-time raw export import. Seed accounts and cases (#20) come next.
 */
export async function runStartupTasks(
  client: ClickHouseClient,
  log: (message: string) => void,
): Promise<void> {
  await migrate(schemaMigrationsRepo(client), await loadMigrations(), log);
  await importRawExport(importRepo(client), await readRawFiles(), DateTime.utc(), log);
}
