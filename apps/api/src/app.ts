import Fastify, { type FastifyInstance } from 'fastify';
import type { ClickHouseProbe } from './clickhouse.js';

export interface AppDeps {
  clickhouse: ClickHouseProbe;
  logger?: boolean;
}

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

const errorBody = (code: string, message: string, details?: unknown): ErrorBody => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false });

  app.setNotFoundHandler((request, reply) => {
    return reply
      .code(404)
      .send(errorBody('NOT_FOUND', `Route ${request.method} ${request.url} not found`));
  });

  app.setErrorHandler((error: { statusCode?: number; message: string }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply
      .code(status)
      .send(errorBody(status >= 500 ? 'INTERNAL' : 'BAD_REQUEST', error.message));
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

  return app;
}
