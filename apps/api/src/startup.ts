import type { ClickHouseClient } from '@clickhouse/client';

/**
 * Runs once after ClickHouse is reachable and before the API accepts requests.
 * Migrations (#17) and seed data (#20) plug in here.
 */
export async function runStartupTasks(_client: ClickHouseClient): Promise<void> {
  // Nothing yet.
}
