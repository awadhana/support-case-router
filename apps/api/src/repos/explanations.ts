import type { ClickHouseClient } from '@clickhouse/client';
import type { NotificationRow } from '../notifications/notifier.js';
import type { CandidateRow, DecisionRow } from '../routing/rows.js';

export interface ExplanationRepo {
  /** Every decision for the case, latest first (DL-10). */
  decisions(caseId: string): Promise<DecisionRow[]>;
  /** Every candidate of every decision for the case. */
  candidates(caseId: string): Promise<CandidateRow[]>;
  notifications(caseId: string): Promise<NotificationRow[]>;
}

export function explanationRepo(client: ClickHouseClient): ExplanationRepo {
  const rows = async <T>(query: string, caseId: string) =>
    (await client.query({ query, query_params: { id: caseId }, format: 'JSONEachRow' })).json<T>();
  return {
    decisions: (caseId) =>
      rows<DecisionRow>(
        `SELECT * FROM routing_decisions WHERE case_id = {id:String}
         ORDER BY decided_at DESC, recorded_at DESC`,
        caseId,
      ),
    // routing_candidates is sorted by agent, so this lookup relies on the bloom filter on case_id.
    candidates: (caseId) =>
      rows<CandidateRow>(
        `SELECT * FROM routing_candidates WHERE case_id = {id:String}
         ORDER BY eligible DESC, rank ASC NULLS LAST, stage, agent_name`,
        caseId,
      ),
    notifications: (caseId) =>
      rows<NotificationRow>(
        'SELECT * FROM notifications WHERE case_id = {id:String} ORDER BY sent_at, channel',
        caseId,
      ),
  };
}
