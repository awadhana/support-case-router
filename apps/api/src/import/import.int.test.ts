import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importRepo } from '../repos/imports.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import { readRawFiles } from './files.js';
import type { RawFiles } from './normalize.js';
import { importRawExport, type ImportStore } from './run.js';

let db: TestDatabase;
let raw: RawFiles;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  raw = await readRawFiles();
});
afterAll(async () => {
  await db.drop();
});

async function count(table: string): Promise<number> {
  const result = await db.client.query({
    query: 'SELECT count() AS n FROM {table:Identifier} FINAL',
    query_params: { table },
    format: 'JSONEachRow',
  });
  const rows = await result.json<{ n: number | string }>();
  return Number(rows[0]?.n);
}

describe('raw export import against ClickHouse (#19)', () => {
  it('finishes after a crash halfway, without duplicating rows', async () => {
    const repo = importRepo(db.client);
    const crashing: ImportStore = {
      ...repo,
      writeTimeOff: () => Promise.reject(new Error('crash after agents')),
    };
    await expect(importRawExport(crashing, raw, DateTime.utc())).rejects.toThrow(
      'crash after agents',
    );
    expect(await count('agents')).toBe(10);
    expect(await count('time_off')).toBe(0);

    expect(await importRawExport(repo, raw, DateTime.utc())).toBe(true);
    expect(await count('agents')).toBe(10);
    expect(await count('time_off')).toBe(4);
    expect(await count('skills')).toBe(8);
  });

  it('does nothing on the next start', async () => {
    expect(await importRawExport(importRepo(db.client), raw, DateTime.utc())).toBe(false);
    expect(await count('agents')).toBe(10);
  });

  it('stores Dev with the swapped, whole-day leave in UTC', async () => {
    const result = await db.client.query({
      query: `SELECT a.email AS email, a.data_flags AS flags, t.starts_at AS starts_at, t.ends_at AS ends_at
              FROM agents AS a FINAL
              INNER JOIN time_off AS t FINAL ON t.agent_id = a.agent_id
              WHERE a.email = {email:String}`,
      query_params: { email: 'dev.raman@example.com' },
      format: 'JSONEachRow',
    });
    expect(await result.json()).toEqual([
      {
        email: 'dev.raman@example.com',
        flags: ['TIME_OFF_DATES_SWAPPED'],
        starts_at: '2027-03-15 04:00:00.000',
        ends_at: '2027-03-20 04:00:00.000',
      },
    ]);
  });
});
