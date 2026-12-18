import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { toCaseDto, type CaseDto } from '../cases/routes.js';
import { notFound, validate } from '../http/errors.js';
import { toIso } from '../http/time.js';
import type { NotificationRow } from '../notifications/notifier.js';
import type { CaseRepo } from '../repos/cases.js';
import type { ExplanationRepo } from '../repos/explanations.js';
import type { CandidateRow, DecisionRow } from '../routing/rows.js';

const params = z.object({ id: z.string().min(1).max(64) });
const MAX_PROFICIENCY = 5;

export interface CandidateDto {
  agentId: string;
  agentName: string;
  stage: string;
  targetLevel: string;
  /** The agent's local wall time when the case arrived. */
  localTime: string;
  eligible: boolean;
  exclusionReasons: string[];
  skillBreakdown: Record<string, number>;
  skillTotal: number;
  skillMax: number;
  scorePercent: number;
  /** Eligible but none of the required skills: ranked last (DL-06). */
  noSkillMatch: boolean;
  assignments7d: number;
  lastAssignedAt: string | null;
  rank: number | null;
  won: boolean;
}

export interface DecisionDto {
  id: string;
  decidedAt: string;
  recordedAt: string;
  trigger: string;
  /** 0 means not specified (DL-02). */
  criticality: number;
  severity: number;
  targetLevel: string;
  outcome: string;
  stage: string;
  winner: { id: string; name: string | null } | null;
  summary: string;
  rulesHash: string;
  notifications: {
    channel: string;
    agentId: string | null;
    urgent: boolean;
    status: string;
    sentAt: string;
  }[];
  /** Eligible agents by rank, then the excluded ones. */
  candidates: CandidateDto[];
}

export interface ExplanationDto {
  case: CaseDto;
  /** Latest first; more than one when the case was re-routed. */
  decisions: DecisionDto[];
}

function toCandidate(c: CandidateRow): CandidateDto {
  const skillTotal = Object.values(c.skill_breakdown).reduce((sum, p) => sum + p, 0);
  const skillMax = MAX_PROFICIENCY * Object.keys(c.skill_breakdown).length;
  return {
    agentId: c.agent_id,
    agentName: c.agent_name,
    stage: c.stage,
    targetLevel: c.target_level,
    localTime: c.local_time,
    eligible: c.eligible,
    exclusionReasons: c.exclusion_reasons,
    skillBreakdown: c.skill_breakdown,
    skillTotal,
    skillMax,
    scorePercent: skillMax === 0 ? 0 : Math.round((skillTotal / skillMax) * 100),
    noSkillMatch: c.eligible && skillTotal === 0,
    assignments7d: c.assignments_7d,
    lastAssignedAt: c.last_assigned_at === null ? null : toIso(c.last_assigned_at),
    rank: c.rank,
    won: c.won,
  };
}

function toDecision(
  d: DecisionRow,
  candidates: CandidateRow[],
  sent: NotificationRow[],
): DecisionDto {
  const mine = candidates.filter((c) => c.decision_id === d.decision_id);
  const winner = mine.find((c) => c.won);
  return {
    id: d.decision_id,
    decidedAt: toIso(d.decided_at),
    recordedAt: toIso(d.recorded_at),
    trigger: d.trigger,
    criticality: d.criticality,
    severity: d.severity,
    targetLevel: d.target_level,
    outcome: d.outcome,
    stage: d.stage,
    winner:
      d.winner_agent_id === null
        ? null
        : { id: d.winner_agent_id, name: winner?.agent_name ?? null },
    summary: d.summary,
    rulesHash: d.rules_hash,
    notifications: sent
      .filter((n) => n.decision_id === d.decision_id)
      .map((n) => ({
        channel: n.channel,
        agentId: n.agent_id,
        urgent: n.urgent,
        status: n.status,
        sentAt: toIso(n.sent_at),
      })),
    candidates: mine.map(toCandidate),
  };
}

/** #33: everything the routing explanation screen needs for one case. */
export function registerExplanationRoutes(
  app: FastifyInstance,
  deps: { cases: CaseRepo; explanations: ExplanationRepo },
): void {
  app.get('/api/cases/:id/explanation', async (request): Promise<ExplanationDto> => {
    const { id } = validate(params, request.params);
    const view = await deps.cases.get(id);
    if (view === undefined) throw notFound('Case');
    const [decisions, candidates, sent] = await Promise.all([
      deps.explanations.decisions(id),
      deps.explanations.candidates(id),
      deps.explanations.notifications(id),
    ]);
    return {
      case: toCaseDto(view),
      decisions: decisions.map((d) => toDecision(d, candidates, sent)),
    };
  });
}
