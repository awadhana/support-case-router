import { randomBytes } from 'node:crypto';
import { createClient, type ClickHouseClient } from '@clickhouse/client';
import { loadMigrations } from '../migrations/files.js';
import { migrate } from '../migrations/runner.js';
import { schemaMigrationsRepo } from '../repos/schema-migrations.js';
import { requireEnv } from './env.js';

export const TEST_DB_PREFIX = 'test_';

export function hostClient(database?: string): ClickHouseClient {
  return createClient({
    url: requireEnv('CLICKHOUSE_HOST_URL'),
    username: requireEnv('CLICKHOUSE_USER'),
    password: requireEnv('CLICKHOUSE_PASSWORD'),
    ...(database === undefined ? {} : { database }),
  });
}

export interface TestDatabase {
  name: string;
  client: ClickHouseClient;
  drop(): Promise<void>;
}

/**
 * Creates a throwaway database named test_<epoch ms>_<random>. Call drop() in afterAll.
 * If a run is killed before drop(), the global setup removes it on a later run.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `${TEST_DB_PREFIX}${String(Date.now())}_${randomBytes(3).toString('hex')}`;
  const admin = hostClient();
  await admin.command({ query: 'CREATE DATABASE {name:Identifier}', query_params: { name } });
  await admin.close();
  const client = hostClient(name);
  return {
    name,
    client,
    async drop() {
      await client.close();
      const cleanup = hostClient();
      await cleanup.command({
        query: 'DROP DATABASE IF EXISTS {name:Identifier}',
        query_params: { name },
      });
      await cleanup.close();
    },
  };
}

/** Applies the real migrations in apps/api/migrations to a test database. */
export async function migrateTestDatabase(client: ClickHouseClient): Promise<void> {
  await migrate(schemaMigrationsRepo(client), await loadMigrations());
}
