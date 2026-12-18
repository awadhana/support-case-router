import type { ClickHouseClient } from '@clickhouse/client';
import { DateTime } from 'luxon';
import { readRawFiles } from './import/files.js';
import { importRawExport } from './import/run.js';
import { loadMigrations } from './migrations/files.js';
import { migrate } from './migrations/runner.js';
import { importRepo } from './repos/imports.js';
import { schemaMigrationsRepo } from './repos/schema-migrations.js';
import { seedRepo } from './repos/seed.js';
import { readSeed } from './seed/seed.js';
import { seedOnce } from './seed/run.js';

/**
 * Runs once after ClickHouse is reachable and before the API accepts requests:
 * migrations, the one-time raw export import, then seed accounts and cases.
 * Routing seeded cases that have no decision yet plugs in here with #31.
 */
export async function runStartupTasks(
  client: ClickHouseClient,
  log: (message: string) => void,
): Promise<void> {
  const now = DateTime.utc();
  await migrate(schemaMigrationsRepo(client), await loadMigrations(), log);
  await importRawExport(importRepo(client), await readRawFiles(), now, log);
  await seedOnce(seedRepo(client), await readSeed(), now, log);
}
