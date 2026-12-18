import type { ClickHouseClient } from '@clickhouse/client';
import type { AgentLoad } from '@scr/routing';
import { fromClickHouse } from '../http/time.js';
import type { NotificationRow } from '../notifications/notifier.js';
import type { CandidateRow, DecisionRow } from '../routing/rows.js';

export interface StoredCase {
  case_id: string;
  account_id: string;
  title: string;
  severity: number;
  required_skills: string[];
  received_at: string;
  created_at: string;
}

/** A stored decision that says it notified someone, but has no notification row (DL-32). */
export interface UnsentDecision {
  decision_id: string;
  case_id: string;
  criticality: number;
  severity: number;
  winner_agent_id: string | null;
  /** Name snapshot from the winning candidate row; null for an escalation. */
  winner_name: string | null;
  summary: string;
}

export interface RoutingStore {
  getCase(caseId: string): Promise<StoredCase | undefined>;
  /** Live account criticality, or undefined when the account is missing or deleted. */
  accountCriticality(accountId: string): Promise<number | undefined>;
  /** Tie-break inputs at `now` (data-model.md, 7-day load query). */
  loads(agentIds: string[], now: string): Promise<AgentLoad[]>;
  /** Cases with no decision yet, oldest first (data-model.md, unrouted-cases query). */
  unroutedCaseIds(): Promise<string[]>;
  /** Decisions marked notified with no stored notification, oldest first (DL-32). */
  decisionsMissingNotifications(): Promise<UnsentDecision[]>;
  writeConfig(hash: string, json: string, createdAt: string): Promise<void>;
  /** Each write carries a deduplication token, so a retry after a crash adds nothing. */
  writeCandidates(rows: CandidateRow[], token: string): Promise<void>;
  writeDecision(row: DecisionRow, token: string): Promise<void>;
  writeNotifications(rows: NotificationRow[], token: string): Promise<void>;
}

export function routingStore(client: ClickHouseClient): RoutingStore {
  const rows = async <T>(query: string, params: Record<string, unknown>) =>
    (await client.query({ query, query_params: params, format: 'JSONEachRow' })).json<T>();
  const insert = async (table: string, values: unknown[], token: string) => {
    await client.insert({
      table,
      values,
      format: 'JSONEachRow',
      clickhouse_settings: { insert_deduplication_token: token },
    });
  };
  return {
    async getCase(caseId) {
      return (
        await rows<StoredCase>('SELECT * FROM cases WHERE case_id = {id:String} LIMIT 1', {
          id: caseId,
        })
      )[0];
    },
    async accountCriticality(accountId) {
      const found = await rows<{ criticality: number }>(
        'SELECT criticality FROM accounts FINAL WHERE account_id = {id:UUID} AND is_deleted = 0',
        { id: accountId },
      );
      return found[0]?.criticality;
    },
    async loads(agentIds, now) {
      if (agentIds.length === 0) return [];
      const found = await rows<{
        agent_id: string;
        assignments_7d: number | string;
        last_assigned_at: string;
      }>(
        `SELECT
             agent_id,
             countIf(decided_at >= {now:DateTime64(3, 'UTC')} - INTERVAL 7 DAY) AS assignments_7d,
             max(decided_at) AS last_assigned_at
         FROM routing_candidates
         WHERE won
           AND agent_id IN {ids:Array(UUID)}
           AND decided_at < {now:DateTime64(3, 'UTC')}
         GROUP BY agent_id`,
        { ids: agentIds, now },
      );
      return found.map((r) => ({
        agentId: r.agent_id,
        assignments7d: Number(r.assignments_7d),
        lastAssignedAt: fromClickHouse(r.last_assigned_at),
      }));
    },
    async unroutedCaseIds() {
      const found = await rows<{ case_id: string }>(
        `SELECT c.case_id AS case_id
         FROM cases AS c
         LEFT ANTI JOIN (SELECT DISTINCT case_id FROM routing_decisions) AS d ON d.case_id = c.case_id
         ORDER BY c.received_at, c.case_id`,
        {},
      );
      return found.map((r) => r.case_id);
    },
    async decisionsMissingNotifications() {
      const result = await client.query({
        query: `SELECT d.decision_id AS decision_id, d.case_id AS case_id,
                       d.criticality AS criticality, d.severity AS severity,
                       d.winner_agent_id AS winner_agent_id, w.agent_name AS winner_name,
                       d.summary AS summary
                FROM routing_decisions AS d
                LEFT ANY JOIN (SELECT decision_id, agent_name FROM routing_candidates WHERE won) AS w
                  ON w.decision_id = d.decision_id
                WHERE d.notified
                  AND d.decision_id NOT IN (SELECT decision_id FROM notifications)
                ORDER BY d.decided_at, d.recorded_at, d.decision_id`,
        format: 'JSONEachRow',
        // Without this an escalation's missing winner would read as '' instead of null.
        clickhouse_settings: { join_use_nulls: 1 },
      });
      return result.json<UnsentDecision>();
    },
    async writeConfig(hash, json, createdAt) {
      await insert(
        'routing_configs',
        [{ rules_hash: hash, config: json, created_at: createdAt }],
        `config:${hash}`,
      );
    },
    writeCandidates: (values, token) => insert('routing_candidates', values, token),
    writeDecision: (row, token) => insert('routing_decisions', [row], token),
    writeNotifications: (values, token) => insert('notifications', values, token),
  };
}
