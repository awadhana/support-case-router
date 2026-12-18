import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import { currentOwner } from './case-ownership.js';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
});
afterAll(async () => {
  await db.drop();
});

const base = {
  case_id: 'X1',
  account_id: '5e0e0000-0000-4000-8000-0000000000aa',
  criticality: 5,
  severity: 1,
  target_level: 'L2',
  summary: '',
  rules_hash: 'abc',
};

describe('currentOwner (#58)', () => {
  it('is empty when an assignment is followed by an escalation for the same case', async () => {
    await db.client.insert({
      table: 'routing_decisions',
      format: 'JSONEachRow',
      values: [
        {
          ...base,
          decision_id: '5e0e0000-0000-4000-8000-000000000001',
          decided_at: '2027-03-17 15:30:00.000',
          recorded_at: '2027-03-17 15:30:01.000',
          trigger: 'CREATED',
          outcome: 'ASSIGNED',
          stage: 'PRIMARY',
          winner_agent_id: '5e0e0000-0000-4000-8000-0000000000bb',
          notified: true,
        },
        {
          ...base,
          decision_id: '5e0e0000-0000-4000-8000-000000000002',
          decided_at: '2027-03-17 16:00:00.000',
          recorded_at: '2027-03-17 16:00:01.000',
          trigger: 'REROUTE',
          outcome: 'ESCALATED',
          stage: 'NONE',
          winner_agent_id: null,
          notified: false,
        },
      ],
    });

    expect(await currentOwner(db.client, 'X1')).toEqual({
      case_id: 'X1',
      owner_agent_id: null,
      outcome: 'ESCALATED',
    });
  });

  it('returns null for a case with no decisions', async () => {
    expect(await currentOwner(db.client, 'NOPE')).toBeNull();
  });
});
