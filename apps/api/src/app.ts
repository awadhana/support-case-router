import type { ClickHouseClient } from '@clickhouse/client';
import Fastify, { type FastifyInstance } from 'fastify';
import { DateTime } from 'luxon';
import { registerAgentRoutes } from './agents/routes.js';
import type { ClickHouseProbe } from './clickhouse.js';
import { errorBody, HttpError } from './http/errors.js';
import { KeyedLock } from './http/lock.js';
import { agentRepo } from './repos/agents.js';
import { timeOffRepo } from './repos/time-off.js';
import { registerTimeOffRoutes } from './time-off/routes.js';

export interface AppDeps {
  clickhouse: ClickHouseProbe;
  /** When given, the data API routes are registered against this client. */
  db?: ClickHouseClient;
  /** Wall clock, for tests. */
  clock?: () => DateTime;
  logger?: boolean;
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false });

  app.setNotFoundHandler((request, reply) => {
    return reply
      .code(404)
      .send(errorBody('NOT_FOUND', `Route ${request.method} ${request.url} not found`));
  });

  app.setErrorHandler((error: { statusCode?: number; message: string }, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message, error.details));
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply
      .code(status)
      .send(
        errorBody(
          status >= 500 ? 'INTERNAL' : 'BAD_REQUEST',
          status >= 500 ? 'Something went wrong' : error.message,
        ),
      );
  });

  app.get('/api/health', async (_request, reply) => {
    const clickhouseUp = await deps.clickhouse.ping().catch(() => false);
    if (!clickhouseUp) {
      return reply.code(503).send(
        errorBody('CLICKHOUSE_UNAVAILABLE', 'ClickHouse did not answer the health check', {
          clickhouse: 'down',
        }),
      );
    }
    return { status: 'ok', clickhouse: 'ok' };
  });

  if (deps.db !== undefined) {
    const lock = new KeyedLock();
    const clock = deps.clock ?? (() => DateTime.utc());
    const agents = agentRepo(deps.db);
    const timeOff = timeOffRepo(deps.db);
    registerAgentRoutes(app, { agents, lock, clock });
    registerTimeOffRoutes(app, { agents, timeOff, lock, clock });
  }

  return app;
}
