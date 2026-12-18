import type { ClickHouseClient } from '@clickhouse/client';
import type { CaseRow } from '../seed/seed.js';

/** A case with its account and the latest decision, if any (DL-10: latest wins). */
export interface CaseView {
  case_id: string;
  title: string;
  severity: number;
  required_skills: string[];
  received_at: string;
  account_id: string;
  account_name: string | null;
  criticality: number | null;
  decision_id: string | null;
  outcome: 'ASSIGNED' | 'ESCALATED' | null;
  owner_agent_id: string | null;
  owner_name: string | null;
  summary: string | null;
}

export interface CaseRepo {
  exists(caseId: string): Promise<boolean>;
  list(): Promise<CaseView[]>;
  get(caseId: string): Promise<CaseView | undefined>;
  /** Append-only; the token makes a retried insert a no-op. */
  insert(row: CaseRow): Promise<void>;
}

const VIEW = `
  WITH latest AS (
    SELECT
        case_id,
        argMax(decision_id, (decided_at, recorded_at))                  AS decision_id,
        argMax(outcome, (decided_at, recorded_at))                      AS outcome,
        argMax(tuple(winner_agent_id), (decided_at, recorded_at)).1     AS owner_agent_id,
        argMax(summary, (decided_at, recorded_at))                      AS summary
    FROM routing_decisions
    GROUP BY case_id
  )
  SELECT
      c.case_id AS case_id, c.title AS title, c.severity AS severity,
      c.required_skills AS required_skills, c.received_at AS received_at,
      c.account_id AS account_id, a.name AS account_name, a.criticality AS criticality,
      l.decision_id AS decision_id, l.outcome AS outcome, l.owner_agent_id AS owner_agent_id,
      w.agent_name AS owner_name, l.summary AS summary
  FROM cases AS c
  LEFT JOIN (SELECT account_id, name, criticality FROM accounts FINAL WHERE is_deleted = 0) AS a
    ON a.account_id = c.account_id
  LEFT JOIN latest AS l ON l.case_id = c.case_id
  LEFT JOIN (SELECT decision_id, agent_name FROM routing_candidates WHERE won) AS w
    ON w.decision_id = l.decision_id`;

export function caseRepo(client: ClickHouseClient): CaseRepo {
  const view = async (where: string, params: Record<string, unknown>) => {
    const result = await client.query({
      query: `${VIEW} ${where} ORDER BY c.received_at DESC, c.case_id LIMIT 500`,
      query_params: params,
      format: 'JSONEachRow',
      clickhouse_settings: { join_use_nulls: 1 },
    });
    return result.json<CaseView>();
  };
  return {
    async exists(caseId) {
      const result = await client.query({
        query: 'SELECT count() AS n FROM cases WHERE case_id = {id:String}',
        query_params: { id: caseId },
        format: 'JSONEachRow',
      });
      return Number((await result.json<{ n: number | string }>())[0]?.n) > 0;
    },
    list: () => view('', {}),
    async get(caseId) {
      return (await view('WHERE c.case_id = {id:String}', { id: caseId }))[0];
    },
    async insert(row) {
      await client.insert({
        table: 'cases',
        values: [row],
        format: 'JSONEachRow',
        clickhouse_settings: { insert_deduplication_token: `case:${row.case_id}` },
      });
    },
  };
}
