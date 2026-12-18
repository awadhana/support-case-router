import type { DateTime } from 'luxon';

export type Level = 'L1' | 'L2' | 'L3';
export type Region = 'AMER' | 'EMEA' | 'APAC';

/**
 * One weekly working block in the agent's local time. `weekday` is the ISO weekday the
 * block starts on (1 = Monday). When `endMinute <= startMinute` the block runs past
 * midnight and still belongs to the day it starts (DL-03). Blocks are [start, end) (DL-15).
 */
export interface WeeklyHours {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface Agent {
  id: string;
  name: string;
  email: string;
  level: Level;
  region: Region;
  /** IANA zone, e.g. Europe/Berlin. */
  timeZone: string;
  /** Severities the agent takes, 1-3. Empty means never eligible (D6). */
  severities: readonly number[];
  /** Skill name to proficiency 1-5. */
  skills: Readonly<Record<string, number>>;
  weeklyHours: readonly WeeklyHours[];
}

/** Time off as [startsAt, endsAt) in UTC (DL-04). */
export interface TimeOff {
  agentId: string;
  startsAt: DateTime;
  endsAt: DateTime;
}

export interface CaseInput {
  caseId: string;
  /** Account criticality 0-5; 0 means not specified (DL-02). */
  criticality: number;
  severity: 1 | 2 | 3;
  requiredSkills: readonly string[];
  receivedAt: DateTime;
}

/**
 * Tie-break inputs, worked out by the caller: assignments in [now - 7 days, now)
 * (DL-18) and the agent's most recent assignment at any time before now.
 */
export interface AgentLoad {
  agentId: string;
  assignments7d: number;
  lastAssignedAt: DateTime | null;
}

export interface RoutingConfig {
  /** SHA-256 of the config, worked out by the caller and copied into the record (DL-13, DL-20). */
  hash: string;
  /** EMEA L1s take no Sev-2 from this local minute of the day, inclusive (DL-14). null = rule off. */
  emeaL1Sev2CutoffMinute: number | null;
}

/** Why an agent was excluded (DL-16). An agent gets every code that applies. */
export type ExclusionReason =
  'WRONG_LEVEL' | 'NOT_WORKING' | 'ON_TIME_OFF' | 'SEVERITY_NOT_ALLOWED' | 'EMEA_L1_SEV2_AFTER_15';

export type CandidateStage = 'PRIMARY' | 'L3_FALLBACK';
export type DecisionStage = CandidateStage | 'NONE';
export type Outcome = 'ASSIGNED' | 'ESCALATED';

export interface SkillScore {
  /** Each required skill to the agent's proficiency, 0 when missing (DL-05). */
  breakdown: Record<string, number>;
  /** Sum of the breakdown: a whole number, used for ranking and ties (DL-19). */
  total: number;
  /** 5 x the number of required skills. */
  max: number;
  /** total / max, 0-1, not rounded. The UI shows it as a whole percent. */
  score: number;
  /** Eligible but no required skill at all: ranked last (DL-06). */
  noSkillMatch: boolean;
}

export interface Candidate {
  agentId: string;
  agentName: string;
  email: string;
  stage: CandidateStage;
  /** Agent's local wall time at the case's received time, e.g. "Mon 2027-03-15 08:30 America/Denver". */
  localTime: string;
  eligible: boolean;
  exclusionReasons: ExclusionReason[];
  skill: SkillScore;
  assignments7d: number;
  lastAssignedAt: DateTime | null;
  /** 1-based rank among eligible agents of this stage; null when excluded. */
  rank: number | null;
  won: boolean;
}

export interface Notification {
  channel: 'AGENT_WEBHOOK' | 'ESCALATION_CHANNEL';
  agentId: string | null;
  urgent: boolean;
}

export interface RouteInput {
  case: CaseInput;
  agents: readonly Agent[];
  timeOff: readonly TimeOff[];
  loads: readonly AgentLoad[];
  config: RoutingConfig;
  /** Business time of the decision (DL-12). */
  now: DateTime;
}

export interface Decision {
  caseId: string;
  decidedAt: DateTime;
  criticality: number;
  severity: number;
  targetLevel: Level;
  outcome: Outcome;
  stage: DecisionStage;
  winnerAgentId: string | null;
  /** Every agent, once per stage it was checked in (DL-17). */
  candidates: Candidate[];
  /** What the caller should send (DL-09, DL-20). */
  notifications: Notification[];
  configHash: string;
  /** One or two plain sentences. */
  summary: string;
}
