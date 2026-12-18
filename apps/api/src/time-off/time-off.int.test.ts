import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AgentDto } from '../agents/schema.js';
import { testApp } from '../test/api.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import type { TimeOffDto } from './schema.js';

let db: TestDatabase;
let app: FastifyInstance;
let omar: AgentDto;
let mei: AgentDto;

const weekdays = (start: string, end: string) =>
  [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start, end }));
const createAgent = async (body: object) =>
  (await app.inject({ method: 'POST', url: '/api/agents', payload: body })).json<AgentDto>();
const postTimeOff = (body: object) =>
  app.inject({ method: 'POST', url: '/api/time-off', payload: body });

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  app = testApp(db);
  const base = { severities: [1, 2, 3], skills: { replication: 4 }, level: 'L2' };
  omar = await createAgent({
    ...base,
    name: 'Omar Haddad',
    email: 'omar@example.com',
    region: 'EMEA',
    timeZone: 'Europe/Berlin',
    weeklyHours: weekdays('09:00', '17:00'),
  });
  mei = await createAgent({
    ...base,
    name: 'Mei Tanaka',
    email: 'mei@example.com',
    level: 'L3',
    region: 'APAC',
    timeZone: 'Asia/Tokyo',
    weeklyHours: weekdays('09:00', '18:00'),
  });
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

describe('time off API (#29)', () => {
  let dentist: TimeOffDto;

  it('stores times with an offset as UTC [start, end)', async () => {
    const res = await postTimeOff({
      agentId: omar.id,
      start: '2027-03-17T12:00:00+01:00',
      end: '2027-03-17T17:00:00+01:00',
      note: 'Dentist',
    });
    expect(res.statusCode).toBe(201);
    dentist = res.json<TimeOffDto>();
    expect(dentist).toMatchObject({
      startsAt: '2027-03-17T11:00:00.000Z',
      endsAt: '2027-03-17T16:00:00.000Z',
      version: 1,
    });
  });

  it("reads whole dates as local days in the agent's zone, end date included (DL-27)", async () => {
    const res = await postTimeOff({ agentId: mei.id, start: '2027-03-18', end: '2027-03-19' });
    expect(res.json()).toMatchObject({
      startsAt: '2027-03-17T15:00:00.000Z',
      endsAt: '2027-03-19T15:00:00.000Z',
    });
  });

  it('rejects mixed, reversed or unknown input', async () => {
    const mixed = await postTimeOff({
      agentId: omar.id,
      start: '2027-03-18',
      end: '2027-03-19T10:00:00Z',
    });
    expect(mixed.statusCode).toBe(400);
    expect(mixed.json()).toMatchObject({
      error: { code: 'VALIDATION_FAILED', details: [{ path: 'end' }] },
    });
    const reversed = await postTimeOff({
      agentId: omar.id,
      start: '2027-03-19',
      end: '2027-03-15',
    });
    expect(reversed.json()).toMatchObject({
      error: { details: [{ path: 'end', message: 'must be after start' }] },
    });
    const noOffset = await postTimeOff({
      agentId: omar.id,
      start: '2027-03-17T12:00',
      end: '2027-03-17T13:00',
    });
    expect(noOffset.statusCode).toBe(400);
    const unknown = await postTimeOff({
      agentId: '00000000-0000-4000-8000-000000000000',
      start: '2027-03-18',
      end: '2027-03-18',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it("lists an agent's time off", async () => {
    const res = await app.inject({ method: 'GET', url: `/api/agents/${omar.id}/time-off` });
    expect(res.json<{ timeOff: TimeOffDto[] }>().timeOff.map((t) => t.note)).toEqual(['Dentist']);
  });

  it('returns working blocks in UTC and overlapping time off for a range and region', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/availability?from=2027-03-17T00:00:00Z&to=2027-03-18T00:00:00Z&region=EMEA',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      from: '2027-03-17T00:00:00.000Z',
      to: '2027-03-18T00:00:00.000Z',
      agents: [
        {
          id: omar.id,
          name: 'Omar Haddad',
          level: 'L2',
          region: 'EMEA',
          timeZone: 'Europe/Berlin',
          blocks: [{ start: '2027-03-17T08:00:00.000Z', end: '2027-03-17T16:00:00.000Z' }],
          timeOff: [dentist],
        },
      ],
    });
  });

  it('limits the range to 14 days and requires from before to (DL-28)', async () => {
    const get = (q: string) => app.inject({ method: 'GET', url: `/api/availability?${q}` });
    expect((await get('from=2027-03-01T00:00:00Z&to=2027-03-16T00:00:00Z')).statusCode).toBe(400);
    expect((await get('from=2027-03-16T00:00:00Z&to=2027-03-15T00:00:00Z')).statusCode).toBe(400);
    expect((await get('from=2027-03-01T00:00:00Z&to=2027-03-15T00:00:00Z')).statusCode).toBe(200);
  });

  it('deletes with expectedVersion and hides the row', async () => {
    const del = (v: number) =>
      app.inject({
        method: 'DELETE',
        url: `/api/time-off/${dentist.id}?expectedVersion=${String(v)}`,
      });
    expect((await del(2)).statusCode).toBe(409);
    expect((await del(1)).statusCode).toBe(204);
    expect((await del(2)).statusCode).toBe(404);
    const res = await app.inject({ method: 'GET', url: `/api/agents/${omar.id}/time-off` });
    expect(res.json()).toEqual({ timeOff: [] });
  });
});
