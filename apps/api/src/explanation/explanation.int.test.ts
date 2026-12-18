import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from '../import/files.js';
import { importRawExport } from '../import/run.js';
import { mockNotifier } from '../notifications/notifier.js';
import { agentRepo } from '../repos/agents.js';
import { importRepo } from '../repos/imports.js';
import { routingStore } from '../repos/routing.js';
import { seedRepo } from '../repos/seed.js';
import { timeOffRepo } from '../repos/time-off.js';
import { routingConfig } from '../routing/config.js';
import { routingService } from '../routing/service.js';
import { seedOnce } from '../seed/run.js';
import { readSeed } from '../seed/seed.js';
import { testApp } from '../test/api.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import type { ExplanationDto } from './routes.js';

let db: TestDatabase;
let app: FastifyInstance;
let service: ReturnType<typeof routingService>;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  await seedOnce(seedRepo(db.client), await readSeed(), DateTime.utc());
  let tick = 0;
  service = routingService({
    agents: agentRepo(db.client),
    timeOff: timeOffRepo(db.client),
    store: routingStore(db.client),
    config: routingConfig(),
    notifier: mockNotifier(),
    // A wall clock that moves forward, so a re-route is recorded after the first decision.
    clock: () =>
      DateTime.fromISO('2027-03-20T00:00:00Z', { zone: 'utc' }).plus({ seconds: tick++ }),
  });
  await service.routeUnrouted();
  app = testApp(db);
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

const explain = async (id: string) =>
  (await app.inject({ method: 'GET', url: `/api/cases/${id}/explanation` })).json<ExplanationDto>();

describe('GET /api/cases/:id/explanation (#33)', () => {
  it('explains S1: the winner first, ranked candidates, then the excluded ones with reasons', async () => {
    const body = await explain('S1');
    expect(body.case).toMatchObject({
      id: 'S1',
      status: 'ASSIGNED',
      owner: { name: "Liam O'Connor" },
    });
    expect(body.decisions).toHaveLength(1);
    const d = body.decisions[0];
    expect(d).toMatchObject({
      decidedAt: '2027-03-15T14:30:00.000Z',
      trigger: 'CREATED',
      criticality: 2,
      severity: 3,
      targetLevel: 'L1',
      outcome: 'ASSIGNED',
      stage: 'PRIMARY',
      winner: { name: "Liam O'Connor" },
      rulesHash: routingConfig().config.hash,
      notifications: [],
    });
    expect(d?.candidates).toHaveLength(10);
    const view = d?.candidates.map((c) => [
      c.agentName,
      c.rank,
      c.scorePercent,
      c.exclusionReasons,
    ]);
    expect(view?.slice(0, 3)).toEqual([
      ["Liam O'Connor", 1, 60, []],
      ['Ben Osei', 2, 40, []],
      ['Sofia Lindqvist', 3, 0, []],
    ]);
    const byName = new Map(d?.candidates.map((c) => [c.agentName, c]));
    expect(byName.get('Ben Osei')).toMatchObject({
      localTime: 'Mon 2027-03-15 08:30 America/Denver',
      skillBreakdown: { ingestion: 2 },
      skillTotal: 2,
      skillMax: 5,
      eligible: true,
      won: false,
    });
    expect(byName.get('Sofia Lindqvist')?.noSkillMatch).toBe(true);
    expect(byName.get('Ada Park')?.exclusionReasons).toEqual(['ON_TIME_OFF']);
    expect(byName.get('Tunde Bakare')?.exclusionReasons).toEqual(['SEVERITY_NOT_ALLOWED']);
    expect(byName.get('Carla Mendes')).toMatchObject({ eligible: false, rank: null });
    expect(byName.get('Carla Mendes')?.exclusionReasons).toContain('WRONG_LEVEL');
  });

  it('shows the tie-break inputs the engine saw (C04)', async () => {
    const d = (await explain('C04')).decisions[0];
    const ranked = d?.candidates.filter((c) => c.eligible);
    expect(ranked?.map((c) => [c.agentName, c.assignments7d, c.lastAssignedAt])).toEqual([
      ['Carla Mendes', 1, '2027-03-15T15:30:00.000Z'],
      ['Omar Haddad', 1, '2027-03-15T15:45:00.000Z'],
    ]);
  });

  it('shows an escalation with both stages and its urgent notification (S3)', async () => {
    const body = await explain('S3');
    const d = body.decisions[0];
    expect(body.case).toMatchObject({ status: 'ESCALATED', owner: null });
    expect(d).toMatchObject({ outcome: 'ESCALATED', stage: 'NONE', winner: null });
    expect(d?.notifications).toEqual([
      {
        channel: 'ESCALATION_CHANNEL',
        agentId: null,
        urgent: true,
        status: 'MOCKED',
        sentAt: expect.any(String) as unknown,
      },
    ]);
    expect(d?.candidates).toHaveLength(12); // 10 at PRIMARY, the 2 L3s again at L3_FALLBACK
    expect(d?.candidates.every((c) => !c.eligible && c.exclusionReasons.length > 0)).toBe(true);
  });

  it('includes earlier decisions, latest first, after a re-route', async () => {
    await service.routeCase('S2', 'REROUTE');
    const body = await explain('S2');
    expect(body.decisions.map((d) => d.trigger)).toEqual(['REROUTE', 'CREATED']);
    expect(body.decisions.every((d) => d.candidates.length === 10)).toBe(true);
    expect(body.case.decisionId).toBe(body.decisions[0]?.id);
  });

  it('returns 404 in the standard error shape for an unknown case', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/cases/NOPE/explanation' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Case not found' } });
  });
});
