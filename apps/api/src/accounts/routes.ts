import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DateTime } from 'luxon';
import { z } from 'zod';
import { expectedVersionQuery, idParams } from '../agents/schema.js';
import { HttpError, notFound, validate, versionConflict } from '../http/errors.js';
import type { KeyedLock } from '../http/lock.js';
import { toClickHouse, toIso } from '../http/time.js';
import type { AccountRepo } from '../repos/accounts.js';
import type { AccountRow } from '../seed/seed.js';

export const accountInput = z.object({
  name: z.string().trim().min(1).max(200),
  criticality: z.int().min(0).max(5),
  region: z.enum(['AMER', 'EMEA', 'APAC']),
});
const accountUpdate = accountInput.extend({ expectedVersion: z.int().min(1) });
const listQuery = z.object({ q: z.string().trim().max(200).optional() });

export interface AccountDto {
  id: string;
  name: string;
  /** 0 means not specified (DL-02). */
  criticality: number;
  region: string;
  version: number;
  updatedAt: string;
}

const toDto = (r: AccountRow): AccountDto => ({
  id: r.account_id,
  name: r.name,
  criticality: r.criticality,
  region: r.region,
  version: r.version,
  updatedAt: toIso(r.updated_at),
});

const duplicateName = (name: string) =>
  new HttpError(409, 'CONFLICT', `Another account is already called ${name}`, { field: 'name' });

/** #30: accounts CRUD, criticality 0-5, with the same version rules as agents (DL-21 to DL-23). */
export function registerAccountRoutes(
  app: FastifyInstance,
  deps: { accounts: AccountRepo; lock: KeyedLock; clock: () => DateTime },
): void {
  const { accounts, lock, clock } = deps;
  const nameKey = (name: string) => `account-name:${name.toLowerCase()}`;

  app.get('/api/accounts', async (request) => {
    const { q } = validate(listQuery, request.query);
    return { accounts: (await accounts.list(q)).map(toDto) };
  });

  app.get('/api/accounts/:id', async (request) => {
    const { id } = validate(idParams, request.params);
    const row = await accounts.get(id);
    if (row === undefined) throw notFound('Account');
    return toDto(row);
  });

  app.post('/api/accounts', async (request, reply) => {
    const input = validate(accountInput, request.body);
    return lock.run(nameKey(input.name), async () => {
      if ((await accounts.idsWithName(input.name)).length > 0) throw duplicateName(input.name);
      const row: AccountRow = {
        account_id: randomUUID(),
        ...input,
        updated_at: toClickHouse(clock()),
        version: 1,
        is_deleted: 0,
      };
      await accounts.insert(row);
      return reply.code(201).send(toDto(row));
    });
  });

  app.put('/api/accounts/:id', async (request) => {
    const { id } = validate(idParams, request.params);
    const { expectedVersion, ...input } = validate(accountUpdate, request.body);
    return lock.run(`account:${id}`, () =>
      lock.run(nameKey(input.name), async () => {
        const current = await accounts.get(id);
        if (current === undefined) throw notFound('Account');
        if (current.version !== expectedVersion) throw versionConflict(current.version);
        if ((await accounts.idsWithName(input.name)).some((other) => other !== id)) {
          throw duplicateName(input.name);
        }
        const row: AccountRow = {
          ...current,
          ...input,
          updated_at: toClickHouse(clock()),
          version: current.version + 1,
        };
        await accounts.insert(row);
        return toDto(row);
      }),
    );
  });

  app.delete('/api/accounts/:id', async (request, reply) => {
    const { id } = validate(idParams, request.params);
    const { expectedVersion } = validate(expectedVersionQuery, request.query);
    return lock.run(`account:${id}`, async () => {
      const current = await accounts.get(id);
      if (current === undefined) throw notFound('Account');
      if (current.version !== expectedVersion) throw versionConflict(current.version);
      await accounts.insert({
        ...current,
        updated_at: toClickHouse(clock()),
        version: current.version + 1,
        is_deleted: 1,
      });
      return reply.code(204).send();
    });
  });
}
