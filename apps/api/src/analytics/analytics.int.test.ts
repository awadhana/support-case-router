import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from '../import/files.js';
import { importRawExport } from '../import/run.js';
import { mockNotifier } from '../notifications/notifier.js';
import { accountRepo } from '../repos/accounts.js';
import { agentRepo } from '../repos/agents.js';
import { caseRepo } from '../repos/cases.js';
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
import type { EscalationsDto, ExclusionsDto, LoadDto } from './routes.js';

let db: TestDatabase;
let app: FastifyInstance;

const routing = (store = routingStore(db.client)) =>
  routingService({
    agents: agentRepo(db.client),
    timeOff: timeOffRepo(db.client),
    store,
    config: routingConfig(),
    notifier: mockNotifier(),
    clock: () => DateTime.utc(),
  });

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  await seedOnce(seedRepo(db.client), await readSeed(), DateTime.utc());
  await routing().routeUnrouted();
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

const reasons = async (query: Record<string, string>) =>
  (await get('exclusions', query)).json<ExclusionsDto>();
const rows = (body: ExclusionsDto) =>
  body.reasons.map((r) => [r.reason, r.exclusions, r.cases, r.agents]);
const WEEK_REASONS = [
  ['NOT_WORKING', 24, 12, 10],
  ['SEVERITY_NOT_ALLOWED', 13, 8, 5],
  ['ON_TIME_OFF', 12, 10, 4],
  ['EMEA_L1_SEV2_AFTER_15', 1, 1, 1],
];

describe('GET /api/analytics/exclusions (#36)', () => {
  it('returns the scenario week: own-level exclusions by reason, most frequent first', async () => {
    const body = await reasons(WEEK);
    expect([body.from, body.to]).toEqual(['2027-03-15T00:00:00.000Z', '2027-03-20T00:00:00.000Z']);
    expect(rows(body)).toEqual(WEEK_REASONS);
  });

  it('includes from and excludes to, to the millisecond (DL-34)', async () => {
    const first = async (query: Record<string, string>, reason: string) =>
      (await reasons(query)).reasons.find((r) => r.reason === reason)?.exclusions;
    expect(await first({ from: C05, to: WEEK.to }, 'NOT_WORKING')).toBe(24);
    expect(await first({ from: plusOneMs(C05), to: WEEK.to }, 'NOT_WORKING')).toBe(23);
    expect(await first({ from: WEEK.from, to: C01 }, 'SEVERITY_NOT_ALLOWED')).toBe(12);
    expect(await first({ from: WEEK.from, to: plusOneMs(C01) }, 'SEVERITY_NOT_ALLOWED')).toBe(13);
  });

  it('returns no reasons for a range with no decision, and 400 for a bad range', async () => {
    const empty = await reasons({ from: '2027-03-14T00:00:00Z', to: C05 });
    expect([empty.to, empty.reasons]).toEqual([C05, []]);
    expect((await get('exclusions', { from: WEEK.to, to: WEEK.from })).statusCode).toBe(400);
  });

  it('does not count candidates whose decision was never stored (DL-36)', async () => {
    const account = (await accountRepo(db.client).list())[0];
    await caseRepo(db.client).insert({
      case_id: 'ORPHAN',
      account_id: account?.account_id ?? '',
      title: 'decision write fails',
      severity: 1,
      required_skills: [],
      received_at: '2027-04-02 10:00:00.000',
      created_at: '2027-04-02 10:00:00.000',
    });
    const crashing = {
      ...routingStore(db.client),
      writeDecision: () => Promise.reject(new Error('crash before the decision row')),
    };
    await expect(routing(crashing).routeCase('ORPHAN')).rejects.toThrow('crash before');
    const april = await reasons({ from: '2027-04-01T00:00:00Z', to: '2027-05-01T00:00:00Z' });
    expect(april.reasons).toEqual([]);
  });
});

const escalations = async (query: Record<string, string>) =>
  (await get('escalations', query)).json<EscalationsDto>();

describe('GET /api/analytics/escalations (#37)', () => {
  it('returns the scenario week by criticality and UTC hour, with the two escalations', async () => {
    const body = await escalations(WEEK);
    expect(body.cells.map((c) => [c.criticality, c.hour, c.cases, c.escalated, c.rate])).toEqual([
      [0, 15, 1, 0, 0],
      [1, 2, 1, 1, 1], // S4
      [2, 14, 2, 0, 0],
      [3, 13, 1, 0, 0],
      [3, 14, 1, 0, 0],
      [4, 6, 1, 0, 0],
      [4, 8, 1, 0, 0],
      [4, 13, 1, 0, 0],
      [4, 15, 3, 0, 0],
      [4, 21, 1, 1, 1], // S3
      [5, 2, 1, 0, 0],
      [5, 15, 1, 0, 0],
    ]);
  });

  it('counts a case once, by its latest decision', async () => {
    const account = (await accountRepo(db.client).list())[0];
    await caseRepo(db.client).insert({
      case_id: 'REROUTED',
      account_id: account?.account_id ?? '',
      title: 'assigned, then escalated',
      severity: 3,
      required_skills: [],
      received_at: '2027-05-03 14:30:00.000',
      created_at: '2027-05-03 14:30:00.000',
    });
    await routing().routeCase('REROUTED');
    const may = { from: '2027-05-01T00:00:00Z', to: '2027-06-01T00:00:00Z' };
    expect((await escalations(may)).cells).toMatchObject([{ hour: 14, cases: 1, escalated: 0 }]);
    // A later decision for the same case, escalated this time.
    await db.client.command({
      query: `INSERT INTO routing_decisions
              SELECT generateUUIDv4(), case_id, decided_at, recorded_at + INTERVAL 1 SECOND,
                     'REROUTE', account_id, criticality, severity, target_level,
                     'ESCALATED', 'NONE', NULL, 'escalated later', false, rules_hash
              FROM routing_decisions WHERE case_id = {id:String}`,
      query_params: { id: 'REROUTED' },
    });
    expect((await escalations(may)).cells).toMatchObject([
      { hour: 14, cases: 1, escalated: 1, rate: 1 },
    ]);
  });

  it('returns no cells for a range with no decision, and 400 for a bad range', async () => {
    expect((await escalations({ from: '2027-03-14T00:00:00Z', to: C05 })).cells).toEqual([]);
    expect((await get('escalations', { from: WEEK.to, to: WEEK.from })).statusCode).toBe(400);
  });
});

describe('after an agent is deleted (DL-23, DL-35)', () => {
  it('drops Liam from the load but keeps his assignments in the totals and the exclusions', async () => {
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
    // Agents count as recorded in the exclusions, so nothing changes there (DL-36).
    expect(rows(await reasons(WEEK))).toEqual(WEEK_REASONS);
  });
});
