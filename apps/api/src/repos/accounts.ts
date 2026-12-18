import type { ClickHouseClient } from '@clickhouse/client';
import type { AccountRow } from '../seed/seed.js';

export interface AccountRepo {
  list(q?: string): Promise<AccountRow[]>;
  get(accountId: string): Promise<AccountRow | undefined>;
  /** Ids of live accounts with this name, case ignored. */
  idsWithName(name: string): Promise<string[]>;
  insert(row: AccountRow): Promise<void>;
}

type Raw = Omit<AccountRow, 'version' | 'is_deleted'> & {
  version: number | string;
  is_deleted: number | string;
};

export function accountRepo(client: ClickHouseClient): AccountRepo {
  const select = async (where: string, params: Record<string, unknown>) => {
    const result = await client.query({
      query: `SELECT account_id, name, criticality, region, updated_at, version, is_deleted
              FROM accounts FINAL WHERE is_deleted = 0 AND ${where} ORDER BY name`,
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
    list: (q) =>
      select(`({q:String} = '' OR positionCaseInsensitive(name, {q:String}) > 0)`, { q: q ?? '' }),
    async get(accountId) {
      return (await select('account_id = {id:UUID}', { id: accountId }))[0];
    },
    async idsWithName(name) {
      return (await select('lower(name) = lower({name:String})', { name })).map(
        (r) => r.account_id,
      );
    },
    async insert(row) {
      await client.insert({ table: 'accounts', values: [row], format: 'JSONEachRow' });
    },
  };
}
