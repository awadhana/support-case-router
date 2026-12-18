import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import type { AgentRow } from '../import/normalize.js';
import type { AgentRepo } from '../repos/agents.js';
import type { RoutingStore, StoredCase } from '../repos/routing.js';
import type { TimeOffRepo } from '../repos/time-off.js';
import type { NotificationRow, OutgoingMessage } from '../notifications/notifier.js';
import { routingConfig } from './config.js';
import type { CandidateRow, DecisionRow } from './rows.js';
import { routingService } from './service.js';

const liam: AgentRow = {
  agent_id: '11111111-1111-4111-8111-111111111111',
  email: 'liam@example.com',
  name: "Liam O'Connor",
  level: 'L1',
  region: 'APAC',
  time_zone: 'Australia/Sydney',
  severities: [2, 3],
  skills: { ingestion: 3 },
  weekly_hours: [1, 2, 3, 4, 5].map((weekday) => ({
    weekday,
    start_minute: 1320,
    end_minute: 360,
  })),
  data_flags: [],
  updated_at: '2027-03-01 00:00:00.000',
  version: 1,
  is_deleted: 0,
};
const s1: StoredCase = {
  case_id: 'S1',
  account_id: '22222222-2222-4222-8222-222222222222',
  title: 'Ingestion lag',
  severity: 3,
  required_skills: ['ingestion'],
  received_at: '2027-03-15 14:30:00.000',
  created_at: '2027-03-14 00:00:00.000',
};

function fakes(opts: { failDecisionOnce?: boolean } = {}) {
  const writes: { kind: string; token: string; rows: unknown[] }[] = [];
  let fail = opts.failDecisionOnce ?? false;
  const store: RoutingStore = {
    getCase: (id) =>
      Promise.resolve(
        id === 'S1' ? s1 : id === 'SEV2' ? { ...s1, case_id: 'SEV2', severity: 2 } : undefined,
      ),
    accountCriticality: () => Promise.resolve(2),
    loads: () => Promise.resolve([]),
    unroutedCaseIds: () => Promise.resolve(['S1']),
    writeConfig: (hash) => {
      writes.push({ kind: 'config', token: hash, rows: [] });
      return Promise.resolve();
    },
    writeCandidates: (rows: CandidateRow[], token) => {
      writes.push({ kind: 'candidates', token, rows });
      return Promise.resolve();
    },
    writeDecision: (row: DecisionRow, token) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('connection lost'));
      }
      writes.push({ kind: 'decision', token, rows: [row] });
      return Promise.resolve();
    },
    writeNotifications: (rows: NotificationRow[], token) => {
      writes.push({ kind: 'notifications', token, rows });
      return Promise.resolve();
    },
  };
  const sent: OutgoingMessage[] = [];
  const notifier = {
    send: (m: OutgoingMessage) => {
      sent.push(m);
      return Promise.resolve('MOCKED');
    },
  };
  const agents = { list: () => Promise.resolve([liam]) } as unknown as AgentRepo;
  const timeOff = { listOverlapping: () => Promise.resolve([]) } as unknown as TimeOffRepo;
  const service = routingService({
    agents,
    timeOff,
    store,
    config: routingConfig(),
    notifier,
    clock: () => DateTime.fromISO('2026-12-18T09:00:00Z', { zone: 'utc' }),
  });
  return { service, writes, sent };
}

describe('routing service (#31)', () => {
  it('writes the config, then the candidates, then the decision last', async () => {
    const { service, writes } = fakes();
    const { decisionId, decision } = await service.routeCase('S1');
    expect(decision.winnerAgentId).toBe(liam.agent_id);
    expect(writes.map((w) => [w.kind, w.token])).toEqual([
      ['config', routingConfig().config.hash],
      ['candidates', `candidates:${decisionId}`],
      ['decision', `decision:${decisionId}`],
    ]);
  });

  it('stores business time as decided_at and the wall clock as recorded_at (DL-12)', async () => {
    const { service, writes } = fakes();
    await service.routeCase('S1');
    const row = writes.find((w) => w.kind === 'decision')?.rows[0] as DecisionRow;
    expect([row.decided_at, row.recorded_at]).toEqual([
      '2027-03-15 14:30:00.000',
      '2026-12-18 09:00:00.000',
    ]);
    expect([row.trigger, row.outcome, row.rules_hash]).toEqual([
      'CREATED',
      'ASSIGNED',
      routingConfig().config.hash,
    ]);
  });

  it('retries a half-written decision with the same id and tokens', async () => {
    const { service, writes } = fakes({ failDecisionOnce: true });
    await expect(service.routeCase('S1')).rejects.toThrow('connection lost');
    const { decisionId } = await service.routeCase('S1');
    const tokens = writes.filter((w) => w.kind === 'candidates').map((w) => w.token);
    expect(tokens).toEqual([`candidates:${decisionId}`, `candidates:${decisionId}`]);
  });

  it('returns 404 for an unknown case', async () => {
    await expect(fakes().service.routeCase('nope')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('notifies the agent after storing a Sev-2 assignment, and records it (#32)', async () => {
    const { service, writes, sent } = fakes();
    const { decisionId } = await service.routeCase('SEV2');
    expect(writes.map((w) => w.kind)).toEqual([
      'config',
      'candidates',
      'decision',
      'notifications',
    ]);
    expect(sent).toEqual([
      {
        channel: 'AGENT_WEBHOOK',
        agentId: liam.agent_id,
        urgent: false,
        payload: expect.objectContaining({ caseId: 'SEV2', agentName: "Liam O'Connor" }) as unknown,
      },
    ]);
    const row = writes.at(-1)?.rows[0] as NotificationRow;
    expect([row.decision_id, row.status, row.sent_at]).toEqual([
      decisionId,
      'MOCKED',
      '2026-12-18 09:00:00.000',
    ]);
    const decision = writes.find((w) => w.kind === 'decision')?.rows[0] as DecisionRow;
    expect(decision.notified).toBe(true);
  });

  it('sends nothing for a Sev-3 assignment', async () => {
    const { service, writes, sent } = fakes();
    await service.routeCase('S1');
    expect(sent).toEqual([]);
    expect(writes.some((w) => w.kind === 'notifications')).toBe(false);
  });
});
