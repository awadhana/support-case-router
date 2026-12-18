import { randomUUID } from 'node:crypto';
import { workingBlocks } from '@scr/routing';
import type { FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { HttpError, notFound, validate, versionConflict } from '../http/errors.js';
import type { KeyedLock } from '../http/lock.js';
import { toClickHouse } from '../http/time.js';
import { expectedVersionQuery, idParams } from '../agents/schema.js';
import type { AgentRepo } from '../repos/agents.js';
import type { TimeOffRepo } from '../repos/time-off.js';
import { toEngineAgent } from '../routing/inputs.js';
import { availabilityQuery, timeOffInput, toDto, toUtcRange } from './schema.js';

export interface TimeOffRouteDeps {
  agents: AgentRepo;
  timeOff: TimeOffRepo;
  lock: KeyedLock;
  clock: () => DateTime;
}

/** #29: time off per agent, and working blocks plus time off across agents for a range. */
export function registerTimeOffRoutes(app: FastifyInstance, deps: TimeOffRouteDeps): void {
  const { agents, timeOff, lock, clock } = deps;

  app.get('/api/agents/:id/time-off', async (request) => {
    const { id } = validate(idParams, request.params);
    if ((await agents.get(id)) === undefined) throw notFound('Agent');
    return { timeOff: (await timeOff.listForAgent(id)).map(toDto) };
  });

  app.post('/api/time-off', async (request, reply) => {
    const input = validate(timeOffInput, request.body);
    const agent = await agents.get(input.agentId);
    if (agent === undefined) throw notFound('Agent');
    const range = toUtcRange(input, agent.time_zone);
    if (range === null) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'The request has invalid fields', [
        { path: 'end', message: 'must be after start' },
      ]);
    }
    const row = {
      time_off_id: randomUUID(),
      agent_id: agent.agent_id,
      starts_at: toClickHouse(range.start),
      ends_at: toClickHouse(range.end),
      source_start: input.start,
      source_end: input.end,
      source_zone: agent.time_zone,
      note: input.note,
      updated_at: toClickHouse(clock()),
      version: 1,
      is_deleted: 0,
    };
    await timeOff.insert(row);
    return reply.code(201).send(toDto(row));
  });

  app.delete('/api/time-off/:id', async (request, reply) => {
    const { id } = validate(idParams, request.params);
    const { expectedVersion } = validate(expectedVersionQuery, request.query);
    return lock.run(`time-off:${id}`, async () => {
      const current = await timeOff.get(id);
      if (current === undefined) throw notFound('Time off');
      if (current.version !== expectedVersion) throw versionConflict(current.version);
      await timeOff.insert({
        ...current,
        updated_at: toClickHouse(clock()),
        version: current.version + 1,
        is_deleted: 1,
      });
      return reply.code(204).send();
    });
  });

  app.get('/api/availability', async (request) => {
    const query = validate(availabilityQuery, request.query);
    const from = DateTime.fromISO(query.from).toUTC();
    const to = DateTime.fromISO(query.to).toUTC();
    const rows = await agents.list(query.region === undefined ? {} : { region: query.region });
    const off = rows.length
      ? await timeOff.listOverlapping(
          rows.map((r) => r.agent_id),
          toClickHouse(from),
          toClickHouse(to),
        )
      : [];
    return {
      from: from.toISO(),
      to: to.toISO(),
      agents: rows.map((row) => ({
        id: row.agent_id,
        name: row.name,
        level: row.level,
        region: row.region,
        timeZone: row.time_zone,
        blocks: workingBlocks(toEngineAgent(row), from, to).map((b) => ({
          start: b.start.toISO(),
          end: b.end.toISO(),
        })),
        timeOff: off.filter((t) => t.agent_id === row.agent_id).map(toDto),
      })),
    };
  });
}
