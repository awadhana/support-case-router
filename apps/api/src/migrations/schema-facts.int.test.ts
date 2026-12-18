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

const decision = {
  decision_id: '0b5d7c2e-0000-4000-8000-000000000001',
  case_id: 'S2',
  decided_at: '2027-03-17 15:30:00.000',
  recorded_at: '2027-03-17 15:30:01.000',
  trigger: 'CREATED',
  account_id: '0b5d7c2e-0000-4000-8000-0000000000aa',
  criticality: 5,
  severity: 1,
  target_level: 'L2',
  outcome: 'ASSIGNED',
  stage: 'PRIMARY',
  winner_agent_id: '0b5d7c2e-0000-4000-8000-0000000000bb',
  summary: 'Assigned to Carla Mendes',
  notified: true,
  rules_hash: 'abc',
};

describe('append-only tables (#16)', () => {
  it('creates the fact tables as MergeTree and routing_configs as ReplacingMergeTree', async () => {
    const result = await db.client.query({
      query:
        'SELECT name, engine FROM system.tables WHERE database = {db:String} AND name IN {names:Array(String)} ORDER BY name',
      query_params: {
        db: db.name,
        names: [
          'cases',
          'routing_decisions',
          'routing_candidates',
          'notifications',
          'routing_configs',
        ],
      },
      format: 'JSONEachRow',
    });
    expect(await result.json()).toEqual([
      { name: 'cases', engine: 'MergeTree' },
      { name: 'notifications', engine: 'MergeTree' },
      { name: 'routing_candidates', engine: 'MergeTree' },
      { name: 'routing_configs', engine: 'ReplacingMergeTree' },
      { name: 'routing_decisions', engine: 'MergeTree' },
    ]);
  });

  it('drops a retried insert that carries the same deduplication token', async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      await db.client.insert({
        table: 'routing_decisions',
        values: [decision],
        format: 'JSONEachRow',
        clickhouse_settings: { insert_deduplication_token: decision.decision_id },
      });
    }
    const result = await db.client.query({
      query: 'SELECT count() AS n FROM routing_decisions WHERE decision_id = {id:UUID}',
      query_params: { id: decision.decision_id },
      format: 'JSONEachRow',
    });
    // UInt64 may come back as a number or a string depending on server settings.
    const rows = await result.json<{ n: number | string }>();
    expect(rows.map((r) => Number(r.n))).toEqual([1]);
  });
});
