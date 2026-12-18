import type { ClickHouseClient } from '@clickhouse/client';
import { loadMigrations } from './migrations/files.js';
import { migrate } from './migrations/runner.js';
import { schemaMigrationsRepo } from './repos/schema-migrations.js';

/**
 * Runs once after ClickHouse is reachable and before the API accepts requests.
 * Seed data (#20) plugs in here after migrations.
 */
export async function runStartupTasks(
  client: ClickHouseClient,
  log: (message: string) => void,
): Promise<void> {
  await migrate(schemaMigrationsRepo(client), await loadMigrations(), log);
}
