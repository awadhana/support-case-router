export type ServiceState = 'ok' | 'down';

export interface HealthView {
  api: ServiceState;
  clickhouse: ServiceState;
}

/** Turns the /api/health response into what the page shows. */
export function toHealthView(httpStatus: number | null, body: unknown): HealthView {
  if (httpStatus === null) return { api: 'down', clickhouse: 'down' };
  const healthy =
    httpStatus === 200 &&
    typeof body === 'object' &&
    body !== null &&
    'clickhouse' in body &&
    body.clickhouse === 'ok';
  // A 503 means the API answered but ClickHouse did not.
  const apiUp = httpStatus === 200 || httpStatus === 503;
  return { api: apiUp ? 'ok' : 'down', clickhouse: healthy ? 'ok' : 'down' };
}
