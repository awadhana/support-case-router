import type { ClickHouseClient } from '@clickhouse/client';

export interface CaseOwnership {
  case_id: string;
  owner_agent_id: string | null;
  outcome: 'ASSIGNED' | 'ESCALATED';
}

/**
 * Current owner of a case: the latest decision wins (DL-10).
 * winner_agent_id is wrapped in tuple() because argMax skips NULLs, so a plain
 * argMax would return the previous owner of a case whose latest decision is ESCALATED.
 */
export async function currentOwner(
  client: ClickHouseClient,
  caseId: string,
): Promise<CaseOwnership | null> {
  const result = await client.query({
    query: `
      SELECT
          case_id,
          argMax(tuple(winner_agent_id), (decided_at, recorded_at)).1 AS owner_agent_id,
          argMax(outcome, (decided_at, recorded_at))                  AS outcome
      FROM routing_decisions
      WHERE case_id = {caseId:String}
      GROUP BY case_id`,
    query_params: { caseId },
    format: 'JSONEachRow',
  });
  const rows = await result.json<CaseOwnership>();
  return rows[0] ?? null;
}
