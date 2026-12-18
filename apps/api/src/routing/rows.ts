import type { Decision } from '@scr/routing';
import { toClickHouse } from '../http/time.js';
import { uuidV5 } from '../import/uuid.js';

export type Trigger = 'CREATED' | 'REROUTE';

export interface DecisionRow {
  decision_id: string;
  case_id: string;
  decided_at: string;
  recorded_at: string;
  trigger: Trigger;
  account_id: string;
  criticality: number;
  severity: number;
  target_level: string;
  outcome: string;
  stage: string;
  winner_agent_id: string | null;
  summary: string;
  notified: boolean;
  rules_hash: string;
}

export interface CandidateRow {
  decision_id: string;
  case_id: string;
  decided_at: string;
  agent_id: string;
  agent_name: string;
  stage: string;
  target_level: string;
  local_time: string;
  eligible: boolean;
  exclusion_reasons: string[];
  score: number;
  skill_breakdown: Record<string, number>;
  assignments_7d: number;
  last_assigned_at: string | null;
  rank: number | null;
  won: boolean;
}

/** Same case, trigger and business time -> same id, so a retried write is deduplicated. */
export const decisionId = (caseId: string, trigger: Trigger, decidedAt: string) =>
  uuidV5(`decision:${caseId}:${trigger}:${decidedAt}`);

/** The engine's decision as table rows (data-model.md, routing_decisions and routing_candidates). */
export function toRows(
  decision: Decision,
  ctx: { accountId: string; trigger: Trigger; recordedAt: string; notified: boolean },
): { decision: DecisionRow; candidates: CandidateRow[] } {
  const decidedAt = toClickHouse(decision.decidedAt);
  const id = decisionId(decision.caseId, ctx.trigger, decidedAt);
  return {
    decision: {
      decision_id: id,
      case_id: decision.caseId,
      decided_at: decidedAt,
      recorded_at: ctx.recordedAt,
      trigger: ctx.trigger,
      account_id: ctx.accountId,
      criticality: decision.criticality,
      severity: decision.severity,
      target_level: decision.targetLevel,
      outcome: decision.outcome,
      stage: decision.stage,
      winner_agent_id: decision.winnerAgentId,
      summary: decision.summary,
      notified: ctx.notified,
      rules_hash: decision.configHash,
    },
    candidates: decision.candidates.map((c) => ({
      decision_id: id,
      case_id: decision.caseId,
      decided_at: decidedAt,
      agent_id: c.agentId,
      agent_name: c.agentName,
      stage: c.stage,
      target_level: c.stage === 'L3_FALLBACK' ? 'L3' : decision.targetLevel,
      local_time: c.localTime,
      eligible: c.eligible,
      exclusion_reasons: c.exclusionReasons,
      score: c.skill.score,
      skill_breakdown: c.skill.breakdown,
      assignments_7d: c.assignments7d,
      last_assigned_at: c.lastAssignedAt === null ? null : toClickHouse(c.lastAssignedAt),
      rank: c.rank,
      won: c.won,
    })),
  };
}
