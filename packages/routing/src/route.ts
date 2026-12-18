import { localTimeLabel } from './availability.js';
import { exclusionReasons, targetLevel } from './eligibility.js';
import { notificationsFor, summarize } from './record.js';
import { skillScore } from './scoring.js';
import { rank } from './tie-break.js';
import type {
  Agent,
  Candidate,
  CandidateStage,
  Decision,
  DecisionStage,
  Level,
  RouteInput,
} from './types.js';

/** Ranks the eligible candidates of one stage in place; returns the winner, if any. */
function rankStage(candidates: Candidate[]): Candidate | undefined {
  const ranked = rank(
    candidates
      .filter((c) => c.eligible)
      .map((c) => ({
        agentId: c.agentId,
        email: c.email,
        skillTotal: c.skill.total,
        assignments7d: c.assignments7d,
        lastAssignedAt: c.lastAssignedAt,
        candidate: c,
      })),
  );
  ranked.forEach((r, i) => {
    r.candidate.rank = i + 1;
  });
  return ranked[0]?.candidate;
}

/** Routes one case: target level, then L3 on shift, then ESCALATED (DL-08). Pure. */
export function route(input: RouteInput): Decision {
  const { case: kase, agents, timeOff, config, now } = input;
  const loads = new Map(input.loads.map((l) => [l.agentId, l]));
  const level = targetLevel(kase.criticality);

  const consider = (agent: Agent, stage: CandidateStage, at: Level): Candidate => {
    const reasons = exclusionReasons(agent, kase, at, timeOff, config);
    const load = loads.get(agent.id);
    return {
      agentId: agent.id,
      agentName: agent.name,
      email: agent.email,
      stage,
      localTime: localTimeLabel(agent, kase.receivedAt),
      eligible: reasons.length === 0,
      exclusionReasons: reasons,
      skill: skillScore(agent, kase.requiredSkills),
      assignments7d: load?.assignments7d ?? 0,
      lastAssignedAt: load?.lastAssignedAt ?? null,
      rank: null,
      won: false,
    };
  };

  const candidates = agents.map((a) => consider(a, 'PRIMARY', level));
  let stage: DecisionStage = 'PRIMARY';
  let winner = rankStage(candidates);
  if (winner === undefined) {
    const fallback = agents
      .filter((a) => a.level === 'L3')
      .map((a) => consider(a, 'L3_FALLBACK', 'L3'));
    candidates.push(...fallback);
    winner = rankStage(fallback);
    stage = winner === undefined ? 'NONE' : 'L3_FALLBACK';
  }
  if (winner !== undefined) winner.won = true;
  const winnerAgentId = winner?.agentId ?? null;

  return {
    caseId: kase.caseId,
    decidedAt: now,
    criticality: kase.criticality,
    severity: kase.severity,
    targetLevel: level,
    outcome: winnerAgentId === null ? 'ESCALATED' : 'ASSIGNED',
    stage,
    winnerAgentId,
    candidates,
    notifications: notificationsFor(kase, winnerAgentId),
    configHash: config.hash,
    summary: summarize(kase, level, stage, candidates),
  };
}
