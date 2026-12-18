import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from '../import/files.js';
import { importRawExport } from '../import/run.js';
import { importRepo } from '../repos/imports.js';
import { testApp } from '../test/api.js';
import { createTestDatabase, migrateTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import type { TimeOffDto } from '../time-off/schema.js';
import type { AgentDto } from './schema.js';

let db: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrateTestDatabase(db.client);
  // The raw export gives Sofia, Tunde, Arjun and Dev one flag each (D2, D4, D5, D6).
  await importRawExport(importRepo(db.client), await readRawFiles(), DateTime.utc());
  app = testApp(db);
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

const named = async (name: string): Promise<AgentDto> => {
  const res = await app.inject({ method: 'GET', url: `/api/agents?q=${encodeURIComponent(name)}` });
  const found = res.json<{ agents: AgentDto[] }>().agents[0];
  if (found === undefined) throw new Error(`no agent named ${name}`);
  return found;
};
/** Saves the whole profile back, as the edit form does, with a few fields changed. */
const edit = async (agent: AgentDto, patch: Partial<AgentDto>) => {
  const { id, version, dataFlags: _flags, updatedAt: _at, ...profile } = agent;
  const res = await app.inject({
    method: 'PUT',
    url: `/api/agents/${id}`,
    payload: { ...profile, ...patch, expectedVersion: version },
  });
  expect(res.statusCode).toBe(200);
  return res.json<AgentDto>();
};
const timeOffOf = async (agent: AgentDto) =>
  (await app.inject({ method: 'GET', url: `/api/agents/${agent.id}/time-off` })).json<{
    timeOff: TimeOffDto[];
  }>().timeOff;
const deleteTimeOff = (t: TimeOffDto) =>
  app.inject({
    method: 'DELETE',
    url: `/api/time-off/${t.id}?expectedVersion=${String(t.version)}`,
  });

describe('data flags are cleared by editing their field (#59, DL-31)', () => {
  it('starts with the four flags the importer set', async () => {
    const flags = async (name: string) => (await named(name)).dataFlags;
    expect(await flags('Sofia')).toEqual(['TIME_ZONE_UNCONFIRMED']);
    expect(await flags('Tunde')).toEqual(['NO_SEVERITIES']);
    expect(await flags('Arjun')).toEqual(['PROFICIENCY_CLAMPED']);
    expect(await flags('Dev')).toEqual(['TIME_OFF_DATES_SWAPPED']);
  });

  it("keeps Sofia's flag when another field is edited, then clears it with her zone", async () => {
    const renamed = await edit(await named('Sofia'), { name: 'Sofia Lindqvist-Berg' });
    expect(renamed).toMatchObject({ dataFlags: ['TIME_ZONE_UNCONFIRMED'], version: 2 });
    const moved = await edit(renamed, { timeZone: 'Europe/Stockholm' });
    expect(moved).toMatchObject({ timeZone: 'Europe/Stockholm', dataFlags: [], version: 3 });
    expect((await named('Sofia')).dataFlags).toEqual([]);
  });

  it("clears Tunde's flag once he has severities", async () => {
    const tunde = await edit(await named('Tunde'), { severities: [3] });
    expect(tunde).toMatchObject({ severities: [3], dataFlags: [] });
  });

  it("keeps Arjun's flag when his skills are saved unchanged, then clears it on a change", async () => {
    const arjun = await named('Arjun');
    expect(arjun.skills).toEqual({ 'query-performance': 4, 'security-access': 5 });
    const same = await edit(arjun, { region: 'EMEA' });
    expect(same.dataFlags).toEqual(['PROFICIENCY_CLAMPED']);
    const fixed = await edit(same, { skills: { 'query-performance': 4, 'security-access': 4 } });
    expect(fixed.dataFlags).toEqual([]);
  });

  it("clears Dev's flag when his swapped time off is deleted, and not before", async () => {
    const dev = await named('Dev');
    const [sick] = await timeOffOf(dev);
    expect(sick?.note).toBe('Sick');
    const extra = await app.inject({
      method: 'POST',
      url: '/api/time-off',
      payload: { agentId: dev.id, start: '2027-04-01', end: '2027-04-02', note: 'Training' },
    });
    expect((await deleteTimeOff(extra.json<TimeOffDto>())).statusCode).toBe(204);
    expect(await named('Dev')).toMatchObject({ dataFlags: ['TIME_OFF_DATES_SWAPPED'], version: 1 });

    if (sick === undefined) throw new Error('Dev has no time off');
    expect((await deleteTimeOff(sick)).statusCode).toBe(204);
    expect(await named('Dev')).toMatchObject({ dataFlags: [], version: 2 });
    expect(await timeOffOf(dev)).toEqual([]);
  });

  it('leaves an agent without the flag untouched when their time off is deleted', async () => {
    const ada = await named('Ada');
    const [vacation] = await timeOffOf(ada);
    if (vacation === undefined) throw new Error('Ada has no time off');
    expect((await deleteTimeOff(vacation)).statusCode).toBe(204);
    expect(await named('Ada')).toMatchObject({ dataFlags: [], version: 1 });
  });
});
