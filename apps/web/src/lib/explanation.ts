import type { CaseDto } from './cases.js';

export interface CandidateDto {
  agentId: string;
  agentName: string;
  stage: string;
  targetLevel: string;
  localTime: string;
  eligible: boolean;
  exclusionReasons: string[];
  skillBreakdown: Record<string, number>;
  scorePercent: number;
  noSkillMatch: boolean;
  assignments7d: number;
  lastAssignedAt: string | null;
  rank: number | null;
  won: boolean;
}

export interface DecisionDto {
  id: string;
  decidedAt: string;
  trigger: string;
  criticality: number;
  severity: number;
  targetLevel: string;
  outcome: string;
  stage: string;
  winner: { id: string; name: string | null } | null;
  summary: string;
  notifications: { channel: string; agentId: string | null; urgent: boolean; status: string }[];
  candidates: CandidateDto[];
}

export interface ExplanationDto {
  case: CaseDto;
  decisions: DecisionDto[];
}

export interface Step {
  title: string;
  text: string;
}

const REASONS: Record<string, string> = {
  WRONG_LEVEL: 'Other level',
  NOT_WORKING: 'Not working',
  ON_TIME_OFF: 'On time off',
  SEVERITY_NOT_ALLOWED: 'Severity not allowed',
  EMEA_L1_SEV2_AFTER_15: 'No Sev-2 for EMEA L1 after 15:00',
};

/** An exclusion code (DL-16) in plain words, the same on chips and in sentences. */
export const reasonLabel = (code: string): string => REASONS[code] ?? code;

/**
 * One row per agent: the L3 check when the agent has one (DL-17), else the first check.
 * Eligible agents come first by rank, then the excluded ones by name.
 */
export function splitCandidates(decision: DecisionDto): {
  ranked: CandidateDto[];
  excluded: CandidateDto[];
} {
  const byAgent = new Map<string, CandidateDto>();
  for (const c of decision.candidates) {
    if (c.stage === 'L3_FALLBACK' || !byAgent.has(c.agentId)) byAgent.set(c.agentId, c);
  }
  const rows = [...byAgent.values()];
  return {
    ranked: rows.filter((c) => c.eligible).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
    excluded: rows
      .filter((c) => !c.eligible)
      .sort((a, b) => a.agentName.localeCompare(b.agentName)),
  };
}

const midSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** "1 of 3 L2 agents was eligible. The others were left out: not working (2)." */
function filterSentence(rows: CandidateDto[], who: string): string {
  const eligible = rows.filter((c) => c.eligible).length;
  const counts = new Map<string, number>();
  for (const c of rows) {
    for (const code of c.exclusionReasons) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const reasons = [...counts]
    .map(([code, n]) => `${midSentence(reasonLabel(code))} (${String(n)})`)
    .join(', ');
  const head = `${String(eligible)} of ${String(rows.length)} ${who} ${eligible > 1 ? 'were' : 'was'} eligible.`;
  return reasons === '' ? head : `${head} The others were left out: ${reasons}.`;
}

/** The decision as four steps: criticality, level, filters, then the winner or the escalation. */
export function explainSteps(decision: DecisionDto): Step[] {
  const { criticality, targetLevel, candidates } = decision;
  // Only agents checked at their own level count here, as in the manager view (DL-36).
  const atLevel = candidates.filter(
    (c) => c.stage === 'PRIMARY' && !c.exclusionReasons.includes('WRONG_LEVEL'),
  );
  const l3 = candidates.filter((c) => c.stage === 'L3_FALLBACK');
  let filters = filterSentence(atLevel, `${targetLevel} agents`);
  if (l3.length > 0) {
    filters += ` So the L3 agents were checked with the same filters: ${filterSentence(l3, '').replace('  ', ' ')}`;
  }

  const eligible = candidates.filter((c) => c.eligible);
  const winner = candidates.find((c) => c.won);
  const urgent = decision.notifications.some((n) => n.urgent);
  const last: Step =
    winner === undefined
      ? {
          title: 'Escalation',
          text: `Nobody was eligible, so the case went to the escalation channel${urgent ? ', marked urgent' : ''}.`,
        }
      : {
          title: 'Winner',
          text:
            `${winner.agentName} ranked first of ${String(eligible.length)} eligible agent${eligible.length === 1 ? '' : 's'}, ` +
            (winner.noSkillMatch
              ? 'with no matching skill (DL-06).'
              : `with a skill match of ${String(winner.scorePercent)}%.`),
        };

  return [
    {
      title: 'Criticality',
      text:
        criticality === 0
          ? 'The account has no criticality specified, which routes like 1 to 3.'
          : `The account has criticality ${String(criticality)}.`,
    },
    {
      title: 'Level',
      text: `Criticality ${criticality >= 4 ? '4 to 5' : '0 to 3'} goes to ${targetLevel}. Severity (Sev-${String(decision.severity)}) never changes the level.`,
    },
    { title: 'Filters', text: filters },
    last,
  ];
}
