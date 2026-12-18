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
import type { LoadDto } from './routes.js';

let db: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  await seedOnce(seedRepo(db.client), await readSeed(), DateTime.utc());
  await routingService({
    agents: agentRepo(db.client),
    timeOff: timeOffRepo(db.client),
    store: routingStore(db.client),
    config: routingConfig(),
    notifier: mockNotifier(),
    clock: () => DateTime.utc(),
  }).routeUnrouted();
  app = testApp(db);
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

const WEEK = { from: '2027-03-15T00:00:00Z', to: '2027-03-20T00:00:00Z' };
// C05 is the first decision of the week (won by Arjun); C01 is Liam's fourth case.
const C05 = '2027-03-15T08:30:00.000Z';
const C01 = '2027-03-19T14:00:00.000Z';
const plusOneMs = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).plus(1).toISO() ?? '';

const get = (path: string, query: Record<string, string>) =>
  app.inject({ method: 'GET', url: `/api/analytics/${path}`, query });
const load = async (query: Record<string, string>) => (await get('load', query)).json<LoadDto>();
const counts = (body: LoadDto) =>
  Object.fromEntries(body.agents.map((a) => [a.name, [a.assigned, a.sev12Assigned]]));
const of = (body: LoadDto, name: string) => body.agents.find((a) => a.name === name)?.assigned;

describe('GET /api/analytics/load (#35)', () => {
  it('returns the scenario week: every agent, busiest first, and the totals', async () => {
    const body = await load(WEEK);
    expect([body.from, body.to]).toEqual(['2027-03-15T00:00:00.000Z', '2027-03-20T00:00:00.000Z']);
    expect(body.agents.map((a) => [a.name, a.assigned, a.sev12Assigned])).toEqual([
      ["Liam O'Connor", 4, 1],
      ['Arjun Nair', 3, 1],
      ['Carla Mendes', 3, 2],
      ['Mei Tanaka', 1, 1],
      ['Omar Haddad', 1, 1],
      ['Sofia Lindqvist', 1, 1],
      ['Ada Park', 0, 0],
      ['Ben Osei', 0, 0],
      ['Dev Raman', 0, 0],
      ['Tunde Bakare', 0, 0],
    ]);
    expect(body.agents[0]).toMatchObject({ level: 'L1', region: 'APAC' });
    expect(body.totals).toEqual({ decisions: 15, assigned: 13, sev12Assigned: 7, escalated: 2 });
  });

  it('includes from and excludes to, to the millisecond (DL-34)', async () => {
    const atFrom = await load({ from: C05, to: WEEK.to });
    const afterFrom = await load({ from: plusOneMs(C05), to: WEEK.to });
    expect([atFrom.totals.decisions, of(atFrom, 'Arjun Nair')]).toEqual([15, 3]);
    expect([afterFrom.totals.decisions, of(afterFrom, 'Arjun Nair')]).toEqual([14, 2]);
    const atTo = await load({ from: WEEK.from, to: C01 });
    const afterTo = await load({ from: WEEK.from, to: plusOneMs(C01) });
    expect([atTo.totals.decisions, of(atTo, "Liam O'Connor")]).toEqual([13, 3]);
    expect([afterTo.totals.decisions, of(afterTo, "Liam O'Connor")]).toEqual([14, 4]);
  });

  it('reads an offset: 09:30 at +01:00 is the instant of C05', async () => {
    const body = await load({ from: '2027-03-15T09:30:00+01:00', to: WEEK.to });
    expect(body.from).toBe(C05);
    expect([body.totals.decisions, of(body, 'Arjun Nair')]).toEqual([15, 3]);
  });

  it('shows ten agents with 0 for a range with no decision, and accepts more than 14 days', async () => {
    const empty = await load({ from: '2027-03-14T00:00:00Z', to: C05 });
    expect(Object.values(counts(empty))).toEqual(Array.from({ length: 10 }, () => [0, 0]));
    expect(empty.totals).toEqual({ decisions: 0, assigned: 0, sev12Assigned: 0, escalated: 0 });
    const long = await load({ from: '2027-03-01T00:00:00Z', to: '2027-03-16T00:00:00Z' });
    expect(long.totals).toEqual({ decisions: 4, assigned: 4, sev12Assigned: 2, escalated: 0 });
  });

  it.each([
    ['from missing', { to: WEEK.to }, 'from'],
    ['to malformed', { from: WEEK.from, to: '2027-03-20' }, 'to'],
    ['to equal to from', { from: WEEK.from, to: WEEK.from }, 'to'],
  ])('answers 400 when %s', async (_name, query, path) => {
    const response = await get('load', query);
    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: { code: string; details: { path: string }[] } }>();
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.map((d) => d.path)).toEqual([path]);
  });
});

describe('after an agent is deleted (DL-23, DL-35)', () => {
  it('drops Liam from the load but keeps his assignments in the totals', async () => {
    const liam = (await agentRepo(db.client).list({ q: 'Liam' }))[0];
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/agents/${liam?.agent_id ?? ''}`,
      query: { expectedVersion: String(liam?.version) },
    });
    expect(deleted.statusCode).toBe(204);
    const body = await load(WEEK);
    expect(body.agents).toHaveLength(9);
    expect(of(body, "Liam O'Connor")).toBeUndefined();
    expect(body.totals).toEqual({ decisions: 15, assigned: 13, sev12Assigned: 7, escalated: 2 });
  });
});
