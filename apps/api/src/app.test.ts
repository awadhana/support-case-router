import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

const probe = (up: boolean) => ({ ping: () => Promise.resolve(up) });

describe('GET /api/health', () => {
  it('returns ok when ClickHouse answers', async () => {
    const app = buildApp({ clickhouse: probe(true) });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', clickhouse: 'ok' });
  });

  it('returns 503 in the standard error shape when ClickHouse is down', async () => {
    const app = buildApp({ clickhouse: probe(false) });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      error: {
        code: 'CLICKHOUSE_UNAVAILABLE',
        message: 'ClickHouse did not answer the health check',
        details: { clickhouse: 'down' },
      },
    });
  });

  it('treats a ping that throws as down', async () => {
    const app = buildApp({ clickhouse: { ping: () => Promise.reject(new Error('ECONNREFUSED')) } });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
  });
});

describe('unknown routes', () => {
  it('return 404 in the standard error shape', async () => {
    const app = buildApp({ clickhouse: probe(true) });
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
