export interface Config {
  host: string;
  port: number;
  /** DL-25: accept cases received in the future (scenario replay). Off unless set to true. */
  allowFutureCases: boolean;
  clickhouse: {
    url: string;
    database: string;
    username: string;
    password: string;
  };
}

/**
 * Reads configuration from the environment. Defaults live only in .env.example,
 * so a missing variable fails fast instead of falling back to a hidden value.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const read = (name: string): string => {
    const value = env[name];
    if (value === undefined || value === '') {
      throw new Error(`Missing environment variable ${name} (see .env.example)`);
    }
    return value;
  };
  const port = Number(read('API_PORT'));
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('API_PORT must be a positive integer');
  }
  return {
    host: read('API_HOST'),
    port,
    allowFutureCases: env.ALLOW_FUTURE_CASES === 'true',
    clickhouse: {
      url: read('CLICKHOUSE_URL'),
      database: read('CLICKHOUSE_DB'),
      username: read('CLICKHOUSE_USER'),
      password: read('CLICKHOUSE_PASSWORD'),
    },
  };
}
