import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { buildApp, type AppDeps } from '../app.js';
import { probeFor } from '../clickhouse.js';
import type { TestDatabase } from './clickhouse.js';

/** The real app against a throwaway database, with a fixed wall clock unless given one. */
export function testApp(db: TestDatabase, deps: Partial<AppDeps> = {}): FastifyInstance {
  return buildApp({
    clickhouse: probeFor(db.client),
    db: db.client,
    clock: () => DateTime.fromISO('2027-03-14T12:00:00Z', { zone: 'utc' }),
    ...deps,
  });
}

/** Row count without FINAL, to prove a refused write wrote nothing. */
export async function rawCount(
  db: TestDatabase,
  table: string,
  where: string,
  params: Record<string, unknown>,
) {
  const result = await db.client.query({
    query: `SELECT count() AS n FROM {table:Identifier} WHERE ${where}`,
    query_params: { table, ...params },
    format: 'JSONEachRow',
  });
  return Number((await result.json<{ n: number | string }>())[0]?.n);
}
