import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AccountDto } from '../accounts/routes.js';
import { readRawFiles } from '../import/files.js';
import { importRawExport } from '../import/run.js';
import { importRepo } from '../repos/imports.js';
import { testApp } from '../test/api.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import type { CaseDto } from './routes.js';

// The wall clock is Wed 2027-03-17 15:30Z: Carla (L2, Los Angeles) is on shift, Omar is at
// the dentist, and nobody at L1 is on shift.
const NOW = '2027-03-17T15:30:00Z';
let db: TestDatabase;
let app: FastifyInstance;
let replay: FastifyInstance;
let granite: AccountDto;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  const clock = () => DateTime.fromISO(NOW, { zone: 'utc' });
  app = testApp(db, { clock });
  replay = testApp(db, { clock, allowFutureCases: true });
});
afterAll(async () => {
  await app.close();
  await replay.close();
  await db.drop();
});

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, ...(payload === undefined ? {} : { payload }) });

describe('accounts API (#30)', () => {
  it('creates an account and validates criticality 0-5', async () => {
    const res = await call('POST', '/api/accounts', {
      name: 'Granite Payments',
      criticality: 5,
      region: 'AMER',
    });
    expect(res.statusCode).toBe(201);
    granite = res.json<AccountDto>();
    expect(granite).toMatchObject({ criticality: 5, version: 1 });

    const bad = await call('POST', '/api/accounts', { name: 'X', criticality: 6, region: 'AMER' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({
      error: { code: 'VALIDATION_FAILED', details: [{ path: 'criticality' }] },
    });
    const zero = await call('POST', '/api/accounts', {
      name: 'Bluefin',
      criticality: 0,
      region: 'EMEA',
    });
    expect(zero.json()).toMatchObject({ criticality: 0 });
  });

  it('refuses a duplicate name and a stale edit, and writes edits as version + 1', async () => {
    const dup = await call('POST', '/api/accounts', {
      name: 'granite payments',
      criticality: 1,
      region: 'AMER',
    });
    expect(dup.json()).toMatchObject({ error: { code: 'CONFLICT' } });
    const body = { name: 'Granite Payments', criticality: 5, region: 'EMEA' };
    const edit = await call('PUT', `/api/accounts/${granite.id}`, { ...body, expectedVersion: 1 });
    expect(edit.json()).toMatchObject({ region: 'EMEA', version: 2 });
    const stale = await call('PUT', `/api/accounts/${granite.id}`, { ...body, expectedVersion: 1 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      error: { code: 'VERSION_CONFLICT', details: { currentVersion: 2 } },
    });
  });

  it('lists, searches and soft-deletes', async () => {
    const names = async (q: string) =>
      (await call('GET', `/api/accounts${q}`))
        .json<{ accounts: AccountDto[] }>()
        .accounts.map((a) => a.name);
    expect(await names('')).toEqual(['Bluefin', 'Granite Payments']);
    expect(await names('?q=gran')).toEqual(['Granite Payments']);
    const bluefin = (await call('GET', '/api/accounts?q=Bluefin')).json<{
      accounts: AccountDto[];
    }>().accounts[0];
    const del = await call('DELETE', `/api/accounts/${bluefin?.id ?? ''}?expectedVersion=1`);
    expect(del.statusCode).toBe(204);
    expect(await names('')).toEqual(['Granite Payments']);
  });
});

describe('cases API (#30)', () => {
  it('lists the skill catalogue for the new case form', async () => {
    const res = await call('GET', '/api/skills');
    expect(res.statusCode).toBe(200);
    const { skills } = res.json<{ skills: { skill: string; label: string }[] }>();
    expect(skills).toHaveLength(8);
    expect(skills).toContainEqual({ skill: 'kafka-integration', label: 'Kafka integration' });
  });

  const sev1 = () => ({
    accountId: granite.id,
    title: 'Replica out of sync',
    severity: 1,
    requiredSkills: ['replication'],
  });
  let caseId = '';

  it('stores the case, routes it once and returns the outcome and winner', async () => {
    const res = await call('POST', '/api/cases', sev1());
    expect(res.statusCode).toBe(201);
    const body = res.json<{
      case: { id: string; receivedAt: string };
      decision: {
        outcome: string;
        stage: string;
        winner: { name: string } | null;
        notifications: unknown[];
      };
    }>();
    caseId = body.case.id;
    expect(caseId).toMatch(/^CASE-[A-Z2-9]{6}$/);
    expect(body.case.receivedAt).toBe('2027-03-17T15:30:00.000Z');
    expect(body.decision).toMatchObject({
      outcome: 'ASSIGNED',
      stage: 'PRIMARY',
      targetLevel: 'L2',
      winner: { name: 'Carla Mendes' },
    });
    expect(body.decision.notifications).toHaveLength(1);
    const decisions = await db.client.query({
      query: 'SELECT count() AS n FROM routing_decisions WHERE case_id = {id:String}',
      query_params: { id: caseId },
      format: 'JSONEachRow',
    });
    expect(Number((await decisions.json<{ n: string }>())[0]?.n)).toBe(1);
  });

  it('returns the escalation when nobody is eligible', async () => {
    const low = (
      await call('POST', '/api/accounts', { name: 'Copperleaf', criticality: 1, region: 'AMER' })
    ).json<AccountDto>();
    const res = await call('POST', '/api/cases', {
      ...sev1(),
      accountId: low.id,
      // Saturday 12:00Z: nobody at L1 or L3 has a shift.
      receivedAt: '2027-03-13T12:00:00Z',
    });
    expect(res.json()).toMatchObject({
      decision: { outcome: 'ESCALATED', stage: 'NONE', winner: null },
    });
  });

  it('accepts severity 1-3 only, known skills only, and a known account only', async () => {
    const paths = async (patch: object) =>
      (await call('POST', '/api/cases', { ...sev1(), ...patch }))
        .json<{ error: { details: { path: string }[] } }>()
        .error.details.map((d) => d.path);
    expect(await paths({ severity: 4 })).toEqual(['severity']);
    expect(await paths({ severity: 0 })).toEqual(['severity']);
    expect(await paths({ requiredSkills: ['kafka'] })).toEqual(['requiredSkills.0']);
    expect(await paths({ requiredSkills: [] })).toEqual(['requiredSkills']);
    const unknown = await call('POST', '/api/cases', {
      ...sev1(),
      accountId: '00000000-0000-4000-8000-000000000000',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('rejects a case received in the future, with 5 minutes of tolerance (DL-25)', async () => {
    const at = (receivedAt: string) => call('POST', '/api/cases', { ...sev1(), receivedAt });
    const future = await at('2027-03-17T15:35:00.001Z');
    expect(future.statusCode).toBe(400);
    expect(future.json()).toMatchObject({
      error: { details: [{ path: 'receivedAt', message: 'must not be in the future' }] },
    });
    expect((await at('2027-03-17T15:35:00Z')).statusCode).toBe(201);
    expect((await at('2027-03-01T10:00:00+01:00')).statusCode).toBe(201);
  });

  it('accepts a future case when ALLOW_FUTURE_CASES is on', async () => {
    const res = await replay.inject({
      method: 'POST',
      url: '/api/cases',
      payload: { ...sev1(), receivedAt: '2027-03-19T21:30:00Z' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ decision: { outcome: 'ESCALATED', winner: null } });
  });

  it('lists cases newest first with their current owner', async () => {
    const list = (await call('GET', '/api/cases')).json<{ cases: CaseDto[] }>().cases;
    expect(list[0]).toMatchObject({
      receivedAt: '2027-03-19T21:30:00.000Z',
      status: 'ESCALATED',
      owner: null,
    });
    const one = (await call('GET', `/api/cases/${caseId}`)).json<CaseDto>();
    expect(one).toMatchObject({
      id: caseId,
      status: 'ASSIGNED',
      owner: { name: 'Carla Mendes' },
      account: { name: 'Granite Payments', criticality: 5 },
      severity: 1,
      requiredSkills: ['replication'],
    });
    expect((await call('GET', '/api/cases/NOPE')).statusCode).toBe(404);
  });

  it('shows a case with no decision as NOT_ROUTED', async () => {
    await db.client.insert({
      table: 'cases',
      values: [
        {
          case_id: 'ORPHAN',
          account_id: granite.id,
          title: 'Stored but never routed',
          severity: 3,
          required_skills: ['billing'],
          received_at: '2027-03-10 10:00:00.000',
          created_at: '2027-03-10 10:00:00.000',
        },
      ],
      format: 'JSONEachRow',
    });
    const one = (await call('GET', '/api/cases/ORPHAN')).json<CaseDto>();
    expect(one).toMatchObject({ status: 'NOT_ROUTED', owner: null, decisionId: null });
  });
});
