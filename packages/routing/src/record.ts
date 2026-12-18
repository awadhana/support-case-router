import type { Candidate, CaseInput, DecisionStage, Level, Notification } from './types.js';

/** Sev-1/2 assignment -> agent webhook; every escalation -> channel, urgent for criticality 4-5 (DL-09). */
export function notificationsFor(
  kase: Pick<CaseInput, 'criticality' | 'severity'>,
  winnerAgentId: string | null,
): Notification[] {
  if (winnerAgentId === null) {
    return [{ channel: 'ESCALATION_CHANNEL', agentId: null, urgent: kase.criticality >= 4 }];
  }
  return kase.severity <= 2
    ? [{ channel: 'AGENT_WEBHOOK', agentId: winnerAgentId, urgent: false }]
    : [];
}

const match = (c: Candidate): string =>
  c.skill.noSkillMatch
    ? 'no matching skill'
    : `a skill match of ${String(Math.round(c.skill.score * 100))}%`;

/** One or two plain sentences for the explanation screen. */
export function summarize(
  kase: CaseInput,
  level: Level,
  stage: DecisionStage,
  candidates: readonly Candidate[],
): string {
  const winner = candidates.find((c) => c.won);
  if (winner === undefined || stage === 'NONE') {
    const urgent = kase.criticality >= 4 ? ' as urgent' : '';
    return `Escalated${urgent}: no ${level} agent and no L3 agent was eligible when the case arrived.`;
  }
  const eligible = candidates.filter((c) => c.stage === stage && c.eligible).length;
  const field = `${String(eligible)} eligible ${stage === 'PRIMARY' ? level : 'L3'} agent${eligible === 1 ? '' : 's'}`;
  const lead =
    stage === 'L3_FALLBACK' ? `No ${level} agent was eligible, so this fell back to L3. ` : '';
  return `${lead}Assigned to ${winner.agentName}, ranked first of ${field}, with ${match(winner)}.`;
}
