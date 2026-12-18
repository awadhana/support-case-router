import type { ClickHouseClient } from '@clickhouse/client';
import type { TimeOffRow } from '../import/normalize.js';

export interface TimeOffRepo {
  listForAgent(agentId: string): Promise<TimeOffRow[]>;
  /** Live rows that overlap [from, to) for the given agents. */
  listOverlapping(agentIds: string[], from: string, to: string): Promise<TimeOffRow[]>;
  get(timeOffId: string): Promise<TimeOffRow | undefined>;
  insert(row: TimeOffRow): Promise<void>;
}

const COLUMNS = `time_off_id, agent_id, starts_at, ends_at,
  source_start, source_end, source_zone, note, updated_at, version, is_deleted`;

type Raw = Omit<TimeOffRow, 'version' | 'is_deleted'> & {
  version: number | string;
  is_deleted: number | string;
};

export function timeOffRepo(client: ClickHouseClient): TimeOffRepo {
  const select = async (where: string, params: Record<string, unknown>) => {
    const result = await client.query({
      query: `SELECT ${COLUMNS} FROM time_off FINAL WHERE is_deleted = 0 AND ${where} ORDER BY starts_at`,
      query_params: params,
      format: 'JSONEachRow',
    });
    return (await result.json<Raw>()).map((r) => ({
      ...r,
      version: Number(r.version),
      is_deleted: Number(r.is_deleted),
    }));
  };
  return {
    listForAgent: (agentId) => select('agent_id = {id:UUID}', { id: agentId }),
    listOverlapping: (agentIds, from, to) =>
      select(
        `agent_id IN {ids:Array(UUID)}
         AND starts_at < {to:DateTime64(3, 'UTC')} AND ends_at > {from:DateTime64(3, 'UTC')}`,
        { ids: agentIds, from, to },
      ),
    async get(timeOffId) {
      return (await select('time_off_id = {id:UUID}', { id: timeOffId }))[0];
    },
    async insert(row) {
      await client.insert({ table: 'time_off', values: [row], format: 'JSONEachRow' });
    },
  };
}
