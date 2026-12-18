import { describe, expect, it } from 'vitest';
import { toHealthView } from './health.js';

describe('toHealthView', () => {
  it('shows both up on a healthy response', () => {
    expect(toHealthView(200, { status: 'ok', clickhouse: 'ok' })).toEqual({
      api: 'ok',
      clickhouse: 'ok',
    });
  });

  it('shows ClickHouse down when the API returns 503', () => {
    expect(toHealthView(503, { error: { code: 'CLICKHOUSE_UNAVAILABLE' } })).toEqual({
      api: 'ok',
      clickhouse: 'down',
    });
  });

  it('shows both down when the request fails or the proxy errors', () => {
    expect(toHealthView(null, undefined)).toEqual({ api: 'down', clickhouse: 'down' });
    expect(toHealthView(502, 'Bad Gateway')).toEqual({ api: 'down', clickhouse: 'down' });
  });
});
