import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const env = {
  API_HOST: '0.0.0.0',
  API_PORT: '3000',
  CLICKHOUSE_URL: 'http://clickhouse:8123',
  CLICKHOUSE_DB: 'support',
  CLICKHOUSE_USER: 'support_app',
  CLICKHOUSE_PASSWORD: 'local-dev-only',
};

describe('loadConfig', () => {
  it('rejects future cases unless ALLOW_FUTURE_CASES is exactly "true" (DL-25)', () => {
    expect(loadConfig(env).allowFutureCases).toBe(false);
    expect(loadConfig({ ...env, ALLOW_FUTURE_CASES: '1' }).allowFutureCases).toBe(false);
    expect(loadConfig({ ...env, ALLOW_FUTURE_CASES: 'true' }).allowFutureCases).toBe(true);
  });

  it('fails fast on a missing variable', () => {
    expect(() => loadConfig({ ...env, API_PORT: '' })).toThrow('API_PORT');
  });
});
