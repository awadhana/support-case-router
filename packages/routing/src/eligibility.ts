import { isOnTimeOff, isWorkingAt } from './availability.js';
import { isAfterEmeaCutoff } from './emea-cutoff.js';
import type { Agent, CaseInput, ExclusionReason, Level, RoutingConfig, TimeOff } from './types.js';

/** Criticality 0-3 -> L1, 4-5 -> L2. Severity never changes it (DL-01, DL-02). */
export function targetLevel(criticality: number): Level {
  return criticality >= 4 ? 'L2' : 'L1';
}

/** Every reason the agent cannot take the case at `level`, in DL-16 order; empty means eligible. */
export function exclusionReasons(
  agent: Agent,
  kase: CaseInput,
  level: Level,
  timeOff: readonly TimeOff[],
  config: RoutingConfig,
): ExclusionReason[] {
  const at = kase.receivedAt;
  const reasons: ExclusionReason[] = [];
  if (agent.level !== level) reasons.push('WRONG_LEVEL');
  if (!isWorkingAt(agent, at)) reasons.push('NOT_WORKING');
  if (isOnTimeOff(agent.id, timeOff, at)) reasons.push('ON_TIME_OFF');
  if (!agent.severities.includes(kase.severity)) reasons.push('SEVERITY_NOT_ALLOWED');
  if (isAfterEmeaCutoff(agent, kase, config)) reasons.push('EMEA_L1_SEV2_AFTER_15');
  return reasons;
}
