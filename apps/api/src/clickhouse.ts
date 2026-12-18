import { createClient, type ClickHouseClient } from '@clickhouse/client';
import type { Config } from './config.js';

/** The part of ClickHouse the health check needs, so tests can use a fake. */
export interface ClickHouseProbe {
  ping(): Promise<boolean>;
}

export function createClickHouse(config: Config['clickhouse']): ClickHouseClient {
  return createClient({
    url: config.url,
    database: config.database,
    username: config.username,
    password: config.password,
  });
}

export function probeFor(client: ClickHouseClient): ClickHouseProbe {
  return {
    async ping() {
      const result = await client.ping();
      return result.success;
    },
  };
}
