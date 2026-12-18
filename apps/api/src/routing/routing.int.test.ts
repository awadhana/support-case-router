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

  it('re-sends notifications that were never stored, oldest first and once (#60, DL-32)', async () => {
    // Three Sev-1 cases for S2's account (criticality 5). Each gets its decision but not its
    // notification, as after a crash between the two writes:
    //   N1, Wed 09:00 in Los Angeles: Carla is the only L2 on shift, so a webhook to her.
    //   N2, Thu 12:00 in Tokyo: no L2 is on shift, so the L3 fallback finds Mei.
    //   N3, Saturday: nobody is on shift, so an urgent escalation with no agent.
    const lost = [
      { case_id: 'N1', at: '2027-03-24 16:00:00.000' },
      { case_id: 'N2', at: '2027-03-25 03:00:00.000' },
      { case_id: 'N3', at: '2027-03-27 12:00:00.000' },
    ];
    const [s2] = await query<{ account_id: string }>(
      'SELECT account_id FROM cases WHERE case_id = {id:String}',
      { id: 'S2' },
    );
    await db.client.insert({
      table: 'cases',
      values: lost.map(({ case_id, at }) => ({
        case_id,
        account_id: s2?.account_id,
        title: 'Notification lost in a crash',
        severity: 1,
        required_skills: ['replication'],
        received_at: at,
        created_at: at,
      })),
      format: 'JSONEachRow',
    });
    const real = routingStore(db.client);
    const crashing: RoutingStore = {
      ...real,
      writeNotifications: () => Promise.reject(new Error('crash before the notification row')),
    };
    for (const { case_id } of lost) {
      await expect(service(crashing).routeCase(case_id)).rejects.toThrow(
        'crash before the notification row',
      );
    }
    // The decisions are stored and marked notified, but nothing was recorded as sent.
    const missing = await real.decisionsMissingNotifications();
    expect(missing.map((d) => [d.case_id, d.criticality, d.severity, d.winner_name])).toEqual([
      ['N1', 5, 1, 'Carla Mendes'],
      ['N2', 5, 1, 'Mei Tanaka'],
      ['N3', 5, 1, null],
    ]);
    expect(missing[2]?.winner_agent_id).toBeNull();

    const logged: string[] = [];
    expect(await service().resendMissingNotifications((m) => logged.push(m))).toBe(3);
    expect(logged).toEqual(['Re-sent 3 notification(s) that were never stored']);
    const stored = () =>
      query<{
        notification_id: string;
        case_id: string;
        decision_id: string;
        channel: string;
        agent_id: string | null;
        urgent: boolean;
        status: string;
        payload: string;
      }>(
        `SELECT notification_id, case_id, decision_id, channel, agent_id, urgent, status, payload
         FROM notifications WHERE case_id IN {ids:Array(String)} ORDER BY case_id`,
        { ids: lost.map((c) => c.case_id) },
      );
    const rows = await stored();
    expect(
      rows.map((r) => [r.case_id, r.decision_id, r.channel, r.agent_id, r.urgent, r.status]),
    ).toEqual([
      [
        'N1',
        missing[0]?.decision_id,
        'AGENT_WEBHOOK',
        missing[0]?.winner_agent_id,
        false,
        'MOCKED',
      ],
      [
        'N2',
        missing[1]?.decision_id,
        'AGENT_WEBHOOK',
        missing[1]?.winner_agent_id,
        false,
        'MOCKED',
      ],
      ['N3', missing[2]?.decision_id, 'ESCALATION_CHANNEL', null, true, 'MOCKED'],
    ]);
    // The payload is the message as sent. It carries the notification id, which is how a
    // receiver recognises a repeat.
    expect(rows.map((r) => JSON.parse(r.payload) as unknown)).toEqual([
      {
        notificationId: rows[0]?.notification_id,
        caseId: 'N1',
        agentId: missing[0]?.winner_agent_id,
        agentName: 'Carla Mendes',
        urgent: false,
        summary: missing[0]?.summary,
      },
      {
        notificationId: rows[1]?.notification_id,
        caseId: 'N2',
        agentId: missing[1]?.winner_agent_id,
        agentName: 'Mei Tanaka',
        urgent: false,
        summary: missing[1]?.summary,
      },
      {
        notificationId: rows[2]?.notification_id,
        caseId: 'N3',
        agentId: null,
        agentName: null,
        urgent: true,
        summary: missing[2]?.summary,
      },
    ]);
    expect(new Set(rows.map((r) => r.notification_id)).size).toBe(3);

    // The next start finds nothing left to send.
    expect(await real.decisionsMissingNotifications()).toEqual([]);
    expect(await service().resendMissingNotifications()).toBe(0);
    expect(await stored()).toHaveLength(3);
  });
});
