import type { Agent, CaseInput, RoutingConfig } from './types.js';

/**
 * EMEA stakeholder request (#46): no Sev-2 to EMEA L1s from the cut-off minute in their
 * own local time, inclusive (DL-14). Turned off when the config has no cut-off.
 */
export function isAfterEmeaCutoff(agent: Agent, kase: CaseInput, config: RoutingConfig): boolean {
  const cutoff = config.emeaL1Sev2CutoffMinute;
  if (cutoff === null) return false;
  if (agent.region !== 'EMEA' || agent.level !== 'L1' || kase.severity !== 2) return false;
  const local = kase.receivedAt.setZone(agent.timeZone);
  return local.hour * 60 + local.minute >= cutoff;
}
