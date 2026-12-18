import type { ClickHouseClient } from '@clickhouse/client';
import { DateTime } from 'luxon';
import { readRawFiles } from './import/files.js';
import { importRawExport } from './import/run.js';
import { loadMigrations } from './migrations/files.js';
import { migrate } from './migrations/runner.js';
import { importRepo } from './repos/imports.js';
import { schemaMigrationsRepo } from './repos/schema-migrations.js';
import { mockNotifier } from './notifications/notifier.js';
import { agentRepo } from './repos/agents.js';
import { routingStore } from './repos/routing.js';
import { seedRepo } from './repos/seed.js';
import { timeOffRepo } from './repos/time-off.js';
import { routingConfig } from './routing/config.js';
import { routingService } from './routing/service.js';
import { readSeed } from './seed/seed.js';
import { seedOnce } from './seed/run.js';

/**
 * Runs once after ClickHouse is reachable and before the API accepts requests:
 * migrations, the one-time raw export import, seed accounts and cases, then routing of
 * every case that has no decision yet, in received order (#31).
 */
export async function runStartupTasks(
  client: ClickHouseClient,
  log: (message: string) => void,
): Promise<void> {
  const now = DateTime.utc();
  await migrate(schemaMigrationsRepo(client), await loadMigrations(), log);
  await importRawExport(importRepo(client), await readRawFiles(), now, log);
  await seedOnce(seedRepo(client), await readSeed(), now, log);
  await routingService({
    agents: agentRepo(client),
    timeOff: timeOffRepo(client),
    store: routingStore(client),
    config: routingConfig(),
    notifier: mockNotifier(log),
    clock: () => DateTime.utc(),
  }).routeUnrouted(log);
}
