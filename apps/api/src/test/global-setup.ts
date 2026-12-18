import { hostClient, TEST_DB_PREFIX } from './clickhouse.js';
import { loadTestEnv } from './env.js';

const STALE_AFTER_MS = 60 * 60 * 1000;

/** Checks ClickHouse is up and drops test databases left behind by killed runs. */
export default async function setup(): Promise<void> {
  loadTestEnv();
  const client = hostClient();
  try {
    const ping = await client.ping();
    if (!ping.success) {
      throw new Error(
        'ClickHouse is not reachable for integration tests. Start it with: docker compose up -d clickhouse',
      );
    }
    const result = await client.query({
      query: 'SELECT name FROM system.databases WHERE startsWith(name, {prefix:String})',
      query_params: { prefix: TEST_DB_PREFIX },
      format: 'JSONEachRow',
    });
    const now = Date.now();
    for (const { name } of await result.json<{ name: string }>()) {
      const createdAt = Number(name.split('_')[1]);
      if (Number.isFinite(createdAt) && now - createdAt > STALE_AFTER_MS) {
        await client.command({
          query: 'DROP DATABASE IF EXISTS {name:Identifier}',
          query_params: { name },
        });
      }
    }
  } finally {
    await client.close();
  }
}
