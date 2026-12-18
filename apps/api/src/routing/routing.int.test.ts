import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from '../import/files.js';
import { importRawExport } from '../import/run.js';
import { agentRepo } from '../repos/agents.js';
import { importRepo } from '../repos/imports.js';
import { routingStore, type RoutingStore } from '../repos/routing.js';
import { seedRepo } from '../repos/seed.js';
import { timeOffRepo } from '../repos/time-off.js';
import { seedOnce } from '../seed/run.js';
import { readSeed } from '../seed/seed.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import { routingConfig } from './config.js';
import { mockNotifier } from '../notifications/notifier.js';
import { routingService } from './service.js';

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  await seedOnce(seedRepo(db.client), await readSeed(), DateTime.utc());
});
afterAll(async () => {
  await db.drop();
});

const service = (store: RoutingStore = routingStore(db.client)) =>
  routingService({
    agents: agentRepo(db.client),
    timeOff: timeOffRepo(db.client),
    store,
    config: routingConfig(),
    notifier: mockNotifier(),
    clock: () => DateTime.utc(),
  });

async function query<T>(sql: string, params: Record<string, unknown> = {}): Promise<T[]> {
  return (
    await db.client.query({ query: sql, query_params: params, format: 'JSONEachRow' })
  ).json<T>();
}

describe('routing service against ClickHouse (#31)', () => {
  it('leaves no duplicate rows when a decision write fails and is retried', async () => {
    const real = routingStore(db.client);
    const crashing: RoutingStore = {
      ...real,
      writeDecision: () => Promise.reject(new Error('crash before the decision row')),
    };
    await expect(service(crashing).routeCase('C05')).rejects.toThrow(
      'crash before the decision row',
    );
    // The candidates are written, but no decision marks the case as routed yet.
    expect(await real.unroutedCaseIds()).toContain('C05');
    await service().routeCase('C05');
    const [row] = await query<{ n: string | number }>(
      'SELECT count() AS n FROM routing_candidates WHERE case_id = {id:String}',
      { id: 'C05' },
    );
    expect(Number(row?.n)).toBe(10);
  });

  it('routes every seeded case with no decision, in received order', async () => {
    expect(await service().routeUnrouted()).toBe(14);
    const owners = await query<{ case_id: string; owner: string }>(
      `SELECT d.case_id AS case_id,
              if(d.outcome = 'ESCALATED', 'ESCALATED', c.agent_name) AS owner
       FROM routing_decisions AS d
       LEFT JOIN (SELECT decision_id, agent_name FROM routing_candidates WHERE won) AS c
         ON c.decision_id = d.decision_id
       ORDER BY d.decided_at`,
    );
    expect(Object.fromEntries(owners.map((o) => [o.case_id, o.owner]))).toEqual({
      C05: 'Arjun Nair',
      S1: "Liam O'Connor",
      C07: 'Carla Mendes',
      C08: 'Omar Haddad',
      C09: 'Mei Tanaka',
      S5: 'Arjun Nair',
      C02: 'Sofia Lindqvist',
      C03: "Liam O'Connor",
      C04: 'Carla Mendes',
      C10: 'Arjun Nair',
      C06: "Liam O'Connor",
      S2: 'Carla Mendes',
      S4: 'ESCALATED',
      C01: "Liam O'Connor",
      S3: 'ESCALATED',
    });
  });

  it('routes nothing on the next start', async () => {
    expect(await service().routeUnrouted()).toBe(0);
    const [row] = await query<{ n: string | number }>('SELECT count() AS n FROM routing_decisions');
    expect(Number(row?.n)).toBe(15);
  });

  it('stores the config behind every decision (DL-13, DL-30)', async () => {
    const rows = await query<{ rules_hash: string; config: string }>(
      'SELECT rules_hash, config FROM routing_configs FINAL',
    );
    expect(rows).toEqual([
      { rules_hash: routingConfig().config.hash, config: routingConfig().json },
    ]);
    const hashes = await query<{ h: string }>(
      'SELECT DISTINCT rules_hash AS h FROM routing_decisions',
    );
    expect(hashes).toEqual([{ h: routingConfig().config.hash }]);
  });

  it('stores a mocked notification for every Sev-1/2 assignment and escalation (#32)', async () => {
    const rows = await query<{ case_id: string; channel: string; urgent: boolean; status: string }>(
      'SELECT case_id, channel, urgent, status FROM notifications ORDER BY case_id',
    );
    expect(rows.map((r) => [r.case_id, r.channel, r.urgent])).toEqual([
      ['C02', 'AGENT_WEBHOOK', false],
      ['C03', 'AGENT_WEBHOOK', false],
      ['C07', 'AGENT_WEBHOOK', false],
      ['C08', 'AGENT_WEBHOOK', false],
      ['C09', 'AGENT_WEBHOOK', false],
      ['S2', 'AGENT_WEBHOOK', false],
      ['S3', 'ESCALATION_CHANNEL', true],
      ['S4', 'ESCALATION_CHANNEL', false],
      ['S5', 'AGENT_WEBHOOK', false],
    ]);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(['MOCKED']));
  });
});
