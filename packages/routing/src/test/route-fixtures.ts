import { route } from '../route.js';
import { agent, CONFIG, kase, utc } from './fixtures.js';
import type { Agent, AgentLoad, CaseInput, Decision, TimeOff } from '../types.js';

/** Shared setup for the route tests. */

// Mon 2027-03-15 15:00Z = 11:00 in New York, inside the default 09:00-17:00 block.
export const AT = utc('2027-03-15T15:00:00Z');
export const l1 = agent({ id: 'l1', name: 'Lee One', level: 'L1', skills: { ingestion: 3 } });
export const l2 = agent({ id: 'l2', name: 'Lou Two', level: 'L2', skills: { ingestion: 4 } });
export const l3 = agent({ id: 'l3', name: 'Lin Three', level: 'L3', skills: { ingestion: 5 } });
export const allDay = (agentId: string): TimeOff => ({
  agentId,
  startsAt: utc('2027-03-15T00:00:00Z'),
  endsAt: utc('2027-03-16T00:00:00Z'),
});

export function run(
  agents: Agent[],
  overrides: Partial<CaseInput> = {},
  timeOff: TimeOff[] = [],
  loads: AgentLoad[] = [],
): Decision {
  return route({
    case: kase({ receivedAt: AT, ...overrides }),
    agents,
    timeOff,
    loads,
    config: CONFIG,
    now: AT,
  });
}
export const winnerName = (d: Decision) => d.candidates.find((c) => c.won)?.agentName ?? null;
