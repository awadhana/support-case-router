import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedRepo } from '../repos/seed.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import { seedOnce, type SeedStore } from './run.js';
import { readSeed, type SeedData } from './seed.js';

let db: TestDatabase;
let seed: SeedData;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  seed = await readSeed();
});
afterAll(async () => {
  await db.drop();
});

/** Accounts is versioned (read with FINAL); cases is an append-only fact table. */
async function count(table: 'accounts' | 'cases'): Promise<number> {
  const result = await db.client.query({
    query:
      table === 'accounts'
        ? 'SELECT count() AS n FROM accounts FINAL'
        : 'SELECT count() AS n FROM cases',
    format: 'JSONEachRow',
  });
  const rows = await result.json<{ n: number | string }>();
  return Number(rows[0]?.n);
}

describe('seed against ClickHouse (#20)', () => {
  it('finishes after a crash that wrote the cases but not the marker, without duplicates', async () => {
    const repo = seedRepo(db.client);
    const crashing: SeedStore = {
      ...repo,
      markImported: () => Promise.reject(new Error('crash before marker')),
    };
    await expect(seedOnce(crashing, seed, DateTime.utc())).rejects.toThrow('crash before marker');
    expect(await count('cases')).toBe(15);

    expect(await seedOnce(repo, seed, DateTime.utc())).toBe(true);
    expect(await count('accounts')).toBe(9);
    expect(await count('cases')).toBe(15);
  });

  it('does nothing on the next start', async () => {
    expect(await seedOnce(seedRepo(db.client), seed, DateTime.utc())).toBe(false);
    expect(await count('cases')).toBe(15);
  });

  it('stores S3 for the criticality-4 account at its UTC time', async () => {
    const result = await db.client.query({
      query: `SELECT c.case_id AS case_id, a.criticality AS criticality, c.received_at AS received_at
              FROM cases AS c
              INNER JOIN accounts AS a FINAL ON a.account_id = c.account_id
              WHERE c.case_id = {id:String}`,
      query_params: { id: 'S3' },
      format: 'JSONEachRow',
    });
    expect(await result.json()).toEqual([
      { case_id: 'S3', criticality: 4, received_at: '2027-03-19 21:30:00.000' },
    ]);
  });
});
