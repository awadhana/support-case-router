import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
});
afterAll(async () => {
  await db.drop();
});

const agentId = '6f1c2a10-0000-4000-8000-000000000001';
const agentRow = (version: number, name: string, isDeleted = 0) => ({
  agent_id: agentId,
  email: 'ada.park@example.com',
  name,
  level: 'L1',
  region: 'AMER',
  time_zone: 'America/New_York',
  severities: [2, 3],
  skills: { 'query-performance': 3, billing: 2 },
  weekly_hours: [{ weekday: 1, start_minute: 540, end_minute: 1020 }],
  data_flags: [],
  updated_at: '2027-03-15 00:00:00.000',
  version,
  is_deleted: isDeleted,
});

async function currentAgents() {
  const result = await db.client.query({
    query: 'SELECT name, version FROM agents FINAL WHERE agent_id = {id:UUID}',
    query_params: { id: agentId },
    format: 'JSONEachRow',
  });
  const rows = await result.json<{ name: string; version: number | string }>();
  // UInt64 may come back as a number or a string depending on server settings.
  return rows.map((r) => ({ name: r.name, version: Number(r.version) }));
}

describe('versioned tables (#15)', () => {
  it('creates agents, skills, time_off and accounts as ReplacingMergeTree', async () => {
    const result = await db.client.query({
      query:
        'SELECT name, engine FROM system.tables WHERE database = {db:String} AND name IN {names:Array(String)} ORDER BY name',
      query_params: { db: db.name, names: ['agents', 'skills', 'time_off', 'accounts'] },
      format: 'JSONEachRow',
    });
    expect(await result.json()).toEqual([
      { name: 'accounts', engine: 'ReplacingMergeTree' },
      { name: 'agents', engine: 'ReplacingMergeTree' },
      { name: 'skills', engine: 'ReplacingMergeTree' },
      { name: 'time_off', engine: 'ReplacingMergeTree' },
    ]);
  });

  it('returns only the latest version under FINAL', async () => {
    await db.client.insert({
      table: 'agents',
      values: [agentRow(1, 'Ada Park')],
      format: 'JSONEachRow',
    });
    await db.client.insert({
      table: 'agents',
      values: [agentRow(2, 'Ada Park-Lee')],
      format: 'JSONEachRow',
    });
    expect(await currentAgents()).toEqual([{ name: 'Ada Park-Lee', version: 2 }]);
  });

  it('hides a row whose latest version has is_deleted = 1', async () => {
    await db.client.insert({
      table: 'agents',
      values: [agentRow(3, 'Ada Park-Lee', 1)],
      format: 'JSONEachRow',
    });
    expect(await currentAgents()).toEqual([]);
  });
});
