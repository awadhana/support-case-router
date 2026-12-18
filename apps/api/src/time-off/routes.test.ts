import Fastify from 'fastify';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { KeyedLock } from '../http/lock.js';
import type { AgentRow, TimeOffRow } from '../import/normalize.js';
import type { AgentRepo } from '../repos/agents.js';
import type { TimeOffRepo } from '../repos/time-off.js';
import { registerTimeOffRoutes } from './routes.js';

const DEV = '11111111-1111-4111-8111-111111111111';
const SICK = '22222222-2222-4222-8222-222222222222';
const LEAVE = '33333333-3333-4333-8333-333333333333';

const dev = (patch: Partial<AgentRow> = {}): AgentRow => ({
  agent_id: DEV,
  email: 'dev.raman@example.com',
  name: 'Dev Raman',
  level: 'L3',
  region: 'AMER',
  time_zone: 'America/New_York',
  severities: [1, 2, 3],
  skills: { replication: 5 },
  weekly_hours: [],
  data_flags: ['TIME_OFF_DATES_SWAPPED'],
  updated_at: '2027-03-01 00:00:00.000',
  version: 1,
  is_deleted: 0,
  ...patch,
});

/** A range the importer found reversed (D2): the instants are in order, the raw dates are not. */
const swapped = (id: string, rawStart: string, rawEnd: string): TimeOffRow => ({
  time_off_id: id,
  agent_id: DEV,
  starts_at: `${rawEnd} 04:00:00.000`,
  ends_at: `${rawStart} 04:00:00.000`,
  source_start: rawStart,
  source_end: rawEnd,
  source_zone: 'America/New_York',
  note: '',
  updated_at: '2027-03-01 00:00:00.000',
  version: 1,
  is_deleted: 0,
});
const sick = () => swapped(SICK, '2027-03-19', '2027-03-15');
const leave = () => swapped(LEAVE, '2027-04-09', '2027-04-05');

/** What a FINAL read returns: the highest version per id, unless that version is a delete. */
function live<T extends { version: number; is_deleted: number }>(
  rows: T[],
  id: (row: T) => string,
) {
  const latest = new Map<string, T>();
  for (const row of rows) {
    if (row.version >= (latest.get(id(row))?.version ?? 0)) latest.set(id(row), row);
  }
  return [...latest.values()].filter((row) => row.is_deleted === 0);
}

/** The real routes and lock over in-memory tables, so the order of reads and writes can be set. */
function setup(
  opts: {
    agent?: AgentRow;
    timeOff?: TimeOffRow[];
    /** The first write to time_off takes this long, while every read answers at once. */
    firstDeleteTakesMs?: number;
    failFirstDelete?: boolean;
  } = {},
) {
  const agentRows = [opts.agent ?? dev()];
  const timeOffRows = opts.timeOff ?? [sick(), leave()];
  let writes = 0;
  const agents = {
    get: (id: string) =>
      Promise.resolve(live(agentRows, (a) => a.agent_id).find((a) => a.agent_id === id)),
    insert: (row: AgentRow) => {
      agentRows.push(row);
      return Promise.resolve();
    },
  } as unknown as AgentRepo;
  const liveTimeOff = () => live(timeOffRows, (t) => t.time_off_id);
  const timeOff: TimeOffRepo = {
    listForAgent: (agentId) => Promise.resolve(liveTimeOff().filter((t) => t.agent_id === agentId)),
    listOverlapping: () => Promise.resolve([]),
    get: (id) => Promise.resolve(liveTimeOff().find((t) => t.time_off_id === id)),
    insert: async (row) => {
      const first = writes++ === 0;
      if (first && opts.failFirstDelete === true) throw new Error('connection lost');
      if (first && opts.firstDeleteTakesMs !== undefined) {
        await new Promise((resolve) => setTimeout(resolve, opts.firstDeleteTakesMs));
      }
      timeOffRows.push(row);
    },
  };
  const app = Fastify();
  registerTimeOffRoutes(app, {
    agents,
    timeOff,
    lock: new KeyedLock(),
    clock: () => DateTime.fromISO('2027-03-14T12:00:00Z', { zone: 'utc' }),
  });
  return {
    del: async (id: string) =>
      (await app.inject({ method: 'DELETE', url: `/api/time-off/${id}?expectedVersion=1` }))
        .statusCode,
    /** Flags and version of the newest agent row, deleted or not. */
    agent: () => {
      const newest = agentRows.reduce((a, b) => (b.version > a.version ? b : a));
      return { flags: newest.data_flags, version: newest.version };
    },
    remaining: () => liveTimeOff().map((t) => t.time_off_id),
  };
}

const FLAGGED = { flags: ['TIME_OFF_DATES_SWAPPED'], version: 1 };
const CLEARED = { flags: [], version: 2 };

describe('deleting swapped time off clears TIME_OFF_DATES_SWAPPED (#59, DL-31)', () => {
  it('keeps the flag while another swapped entry is left, and clears it with the last one', async () => {
    const { del, agent, remaining } = setup();
    expect(await del(SICK)).toBe(204);
    expect(agent()).toEqual(FLAGGED);
    expect(remaining()).toEqual([LEAVE]);
    expect(await del(LEAVE)).toBe(204);
    expect(agent()).toEqual(CLEARED);
    expect(remaining()).toEqual([]);
  });

  it('clears the flag when the last two swapped entries are deleted at the same moment', async () => {
    // The first delete is still being written when the second request looks for other swapped
    // entries. The second must wait for it, or each would see the other entry and keep the flag.
    const { del, agent, remaining } = setup({ firstDeleteTakesMs: 30 });
    expect(await Promise.all([del(SICK), del(LEAVE)])).toEqual([204, 204]);
    expect(remaining()).toEqual([]);
    expect(agent()).toEqual(CLEARED);
  });

  it('can be sent again when the delete fails after the flag was cleared', async () => {
    const { del, agent, remaining } = setup({ timeOff: [sick()], failFirstDelete: true });
    expect(await del(SICK)).toBe(500);
    // The flag goes first, so the entry is still there and the same delete still applies.
    expect(agent()).toEqual(CLEARED);
    expect(remaining()).toEqual([SICK]);
    expect(await del(SICK)).toBe(204);
    expect(remaining()).toEqual([]);
    expect(agent()).toEqual(CLEARED);
  });

  it('deletes the entry of a deleted agent without writing an agent row', async () => {
    const gone = { flags: ['TIME_OFF_DATES_SWAPPED'], version: 2 };
    const { del, agent, remaining } = setup({
      agent: dev({ version: 2, is_deleted: 1 }),
      timeOff: [sick()],
    });
    expect(await del(SICK)).toBe(204);
    expect(agent()).toEqual(gone);
    expect(remaining()).toEqual([]);
  });
});
