import type { ClickHouseClient } from '@clickhouse/client';
import type { ImportStore } from '../import/run.js';

export function importRepo(client: ClickHouseClient): ImportStore {
  const insert = async (table: string, values: unknown[]) => {
    if (values.length > 0) await client.insert({ table, values, format: 'JSONEachRow' });
  };
  return {
    async isImported(name) {
      const result = await client.query({
        query: 'SELECT count() AS n FROM data_imports FINAL WHERE name = {name:String}',
        query_params: { name },
        format: 'JSONEachRow',
      });
      const rows = await result.json<{ n: number | string }>();
      return Number(rows[0]?.n ?? 0) > 0;
    },
    writeSkills: (rows) => insert('skills', rows),
    writeAgents: (rows) => insert('agents', rows),
    writeTimeOff: (rows) => insert('time_off', rows),
    async markImported(name, checksum, rows) {
      await insert('data_imports', [{ name, checksum, rows }]);
    },
  };
}
