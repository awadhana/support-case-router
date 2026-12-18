import type { ClickHouseClient } from '@clickhouse/client';
import type { AgentRow } from '../import/normalize.js';

export interface AgentFilter {
  q?: string;
  level?: string;
  region?: string;
  skill?: string;
}

export interface AgentRepo {
  list(filter: AgentFilter): Promise<AgentRow[]>;
  /** Current version, or undefined when missing or deleted. */
  get(agentId: string): Promise<AgentRow | undefined>;
  /** Ids of live agents with this (lower-case) email. */
  idsWithEmail(email: string): Promise<string[]>;
  insert(row: AgentRow): Promise<void>;
}

const COLUMNS = `agent_id, email, name, toString(level) AS level, region, time_zone, severities,
  skills, weekly_hours, data_flags, toString(updated_at) AS updated_at, version, is_deleted`;

type Raw = Omit<AgentRow, 'version' | 'is_deleted'> & {
  version: number | string;
  is_deleted: number | string;
};
const fromRaw = (r: Raw): AgentRow => ({
  ...r,
  version: Number(r.version),
  is_deleted: Number(r.is_deleted),
});

export function agentRepo(client: ClickHouseClient): AgentRepo {
  const select = async (where: string, params: Record<string, unknown>) => {
    const result = await client.query({
      query: `SELECT ${COLUMNS} FROM agents FINAL WHERE is_deleted = 0 AND ${where} ORDER BY name, email`,
      query_params: params,
      format: 'JSONEachRow',
    });
    return (await result.json<Raw>()).map(fromRaw);
  };
  return {
    list: (f) =>
      select(
        `({q:String} = '' OR positionCaseInsensitive(name, {q:String}) > 0
            OR positionCaseInsensitive(email, {q:String}) > 0)
         AND ({level:String} = '' OR toString(level) = {level:String})
         AND ({region:String} = '' OR region = {region:String})
         AND ({skill:String} = '' OR mapContains(skills, {skill:String}))`,
        { q: f.q ?? '', level: f.level ?? '', region: f.region ?? '', skill: f.skill ?? '' },
      ),
    async get(agentId) {
      return (await select('agent_id = {id:UUID}', { id: agentId }))[0];
    },
    async idsWithEmail(email) {
      return (await select('email = {email:String}', { email })).map((r) => r.agent_id);
    },
    async insert(row) {
      await client.insert({ table: 'agents', values: [row], format: 'JSONEachRow' });
    },
  };
}
