import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DateTime } from 'luxon';
import { HttpError, notFound, validate, versionConflict } from '../http/errors.js';
import type { KeyedLock } from '../http/lock.js';
import { toClickHouse, toIso } from '../http/time.js';
import type { AgentRepo } from '../repos/agents.js';
import { flagsAfterEdit } from './flags.js';
import {
  agentFilter,
  agentInput,
  agentUpdate,
  expectedVersionQuery,
  idParams,
  toDto,
  toRow,
} from './schema.js';

export interface AgentRouteDeps {
  agents: AgentRepo;
  lock: KeyedLock;
  clock: () => DateTime;
}

const duplicateEmail = (email: string) =>
  new HttpError(409, 'CONFLICT', `Another agent already uses ${email}`, { field: 'email' });

/** #28: list, search, create, edit and delete agents (DL-21 to DL-23, DL-26). */
export function registerAgentRoutes(app: FastifyInstance, deps: AgentRouteDeps): void {
  const { agents, lock, clock } = deps;
  const dto = (row: Parameters<typeof toDto>[0]) => toDto(row, toIso(row.updated_at));

  app.get('/api/agents', async (request) => {
    const filter = validate(agentFilter, request.query);
    return { agents: (await agents.list(filter)).map(dto) };
  });

  app.get('/api/agents/:id', async (request) => {
    const { id } = validate(idParams, request.params);
    const row = await agents.get(id);
    if (row === undefined) throw notFound('Agent');
    return dto(row);
  });

  app.post('/api/agents', async (request, reply) => {
    const input = validate(agentInput, request.body);
    return lock.run(`agent-email:${input.email}`, async () => {
      if ((await agents.idsWithEmail(input.email)).length > 0) throw duplicateEmail(input.email);
      const row = toRow(input, {
        agentId: randomUUID(),
        dataFlags: [],
        version: 1,
        updatedAt: toClickHouse(clock()),
      });
      await agents.insert(row);
      return reply.code(201).send(dto(row));
    });
  });

  app.put('/api/agents/:id', async (request) => {
    const { id } = validate(idParams, request.params);
    const { expectedVersion, ...input } = validate(agentUpdate, request.body);
    return lock.run(`agent:${id}`, () =>
      lock.run(`agent-email:${input.email}`, async () => {
        const current = await agents.get(id);
        if (current === undefined) throw notFound('Agent');
        if (current.version !== expectedVersion) throw versionConflict(current.version);
        if ((await agents.idsWithEmail(input.email)).some((other) => other !== id)) {
          throw duplicateEmail(input.email);
        }
        const edited = toRow(input, {
          agentId: id,
          dataFlags: current.data_flags,
          version: current.version + 1,
          updatedAt: toClickHouse(clock()),
        });
        // DL-31: a flag goes once the field it is about has been changed.
        const row = { ...edited, data_flags: flagsAfterEdit(current, edited) };
        await agents.insert(row);
        return dto(row);
      }),
    );
  });

  app.delete('/api/agents/:id', async (request, reply) => {
    const { id } = validate(idParams, request.params);
    const { expectedVersion } = validate(expectedVersionQuery, request.query);
    return lock.run(`agent:${id}`, async () => {
      const current = await agents.get(id);
      if (current === undefined) throw notFound('Agent');
      if (current.version !== expectedVersion) throw versionConflict(current.version);
      await agents.insert({
        ...current,
        updated_at: toClickHouse(clock()),
        version: current.version + 1,
        is_deleted: 1,
      });
      return reply.code(204).send();
    });
  });
}
