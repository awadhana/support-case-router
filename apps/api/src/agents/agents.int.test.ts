import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rawCount, testApp } from '../test/api.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import type { AgentDto } from './schema.js';

let db: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  app = testApp(db);
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

const ada = {
  name: 'Ada Park',
  email: 'Ada.Park@Example.com',
  level: 'L1',
  region: 'AMER',
  timeZone: 'America/New_York',
  severities: [2, 3],
  skills: { 'query-performance': 3, billing: 2 },
  weeklyHours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '09:00', end: '17:00' })),
};
const mei = {
  ...ada,
  name: 'Mei Tanaka',
  email: 'mei.tanaka@example.com',
  level: 'L3',
  region: 'APAC',
  timeZone: 'Asia/Tokyo',
  skills: { replication: 5 },
};

const post = (body: object) => app.inject({ method: 'POST', url: '/api/agents', payload: body });
const put = (id: string, body: object) =>
  app.inject({ method: 'PUT', url: `/api/agents/${id}`, payload: body });

describe('agents API (#28)', () => {
  let adaId = '';

  it('creates an agent at version 1 with a lower-case email', async () => {
    const res = await post(ada);
    expect(res.statusCode).toBe(201);
    const body = res.json<AgentDto>();
    adaId = body.id;
    expect(body).toMatchObject({
      email: 'ada.park@example.com',
      version: 1,
      dataFlags: [],
      updatedAt: '2027-03-14T12:00:00.000Z',
      weeklyHours: expect.arrayContaining([
        { weekday: 1, start: '09:00', end: '17:00' },
      ]) as unknown,
    });
    expect((await post(mei)).statusCode).toBe(201);
  });

  it('lists every failing field in details', async () => {
    const res = await post({
      ...ada,
      email: 'not-an-email',
      timeZone: 'CET',
      skills: { kafka: 3 },
      weeklyHours: [{ weekday: 1, start: '9am', end: '17:00' }],
    });
    expect(res.statusCode).toBe(400);
    const { error } = res.json<{ error: { code: string; details: { path: string }[] } }>();
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details.map((d) => d.path)).toEqual([
      'email',
      'timeZone',
      'skills.kafka',
      'weeklyHours.0.start',
    ]);
  });

  it('refuses a second agent with the same email, whatever its case', async () => {
    const res = await post({ ...ada, email: 'ADA.PARK@example.com' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'CONFLICT' } });
  });

  it('searches by name or email and filters by level, region and skill', async () => {
    const names = async (query: string) =>
      (await app.inject({ method: 'GET', url: `/api/agents${query}` }))
        .json<{ agents: AgentDto[] }>()
        .agents.map((a) => a.name);
    expect(await names('')).toEqual(['Ada Park', 'Mei Tanaka']);
    expect(await names('?q=TANAKA')).toEqual(['Mei Tanaka']);
    expect(await names('?q=ada.park@')).toEqual(['Ada Park']);
    expect(await names('?level=L3')).toEqual(['Mei Tanaka']);
    expect(await names('?region=AMER')).toEqual(['Ada Park']);
    expect(await names('?skill=billing')).toEqual(['Ada Park']);
    expect(await names('?skill=billing&region=APAC')).toEqual([]);
  });

  it('returns 404 for an unknown agent and 400 for a malformed id', async () => {
    const missing = await app.inject({
      method: 'GET',
      url: '/api/agents/00000000-0000-4000-8000-000000000000',
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect((await app.inject({ method: 'GET', url: '/api/agents/nope' })).statusCode).toBe(400);
  });

  it('writes an edit as version + 1 and reads it back with FINAL (DL-21)', async () => {
    const res = await put(adaId, { ...ada, name: 'Ada Park-Lee', expectedVersion: 1 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Ada Park-Lee', version: 2 });
    const read = await app.inject({ method: 'GET', url: `/api/agents/${adaId}` });
    expect(read.json()).toMatchObject({ name: 'Ada Park-Lee', version: 2 });
  });

  it('refuses a stale expectedVersion and writes nothing (DL-22)', async () => {
    const res = await put(adaId, { ...ada, name: 'Overwritten', expectedVersion: 1 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: {
        code: 'VERSION_CONFLICT',
        message: 'This record was changed by someone else; reload it',
        details: { currentVersion: 2 },
      },
    });
    expect(await rawCount(db, 'agents', 'agent_id = {id:UUID}', { id: adaId })).toBe(2);
  });

  it('lets exactly one of two simultaneous edits win', async () => {
    const [a, b] = await Promise.all([
      put(adaId, { ...ada, name: 'Manager A', expectedVersion: 2 }),
      put(adaId, { ...ada, name: 'Manager B', expectedVersion: 2 }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const read = await app.inject({ method: 'GET', url: `/api/agents/${adaId}` });
    expect(read.json()).toMatchObject({ version: 3 });
  });

  it('deletes with expectedVersion, then hides the agent (DL-23)', async () => {
    const del = (v: number) =>
      app.inject({ method: 'DELETE', url: `/api/agents/${adaId}?expectedVersion=${String(v)}` });
    expect((await del(1)).statusCode).toBe(409);
    expect((await del(3)).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `/api/agents/${adaId}` })).statusCode).toBe(404);
    const list = await app.inject({ method: 'GET', url: '/api/agents' });
    expect(list.json<{ agents: AgentDto[] }>().agents.map((a) => a.name)).toEqual(['Mei Tanaka']);
  });

  it('frees a deleted agent email for reuse', async () => {
    expect((await post(ada)).statusCode).toBe(201);
  });
});
