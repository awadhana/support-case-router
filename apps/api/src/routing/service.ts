import { route, type Decision, type RoutingConfig } from '@scr/routing';
import type { DateTime } from 'luxon';
import { HttpError, notFound } from '../http/errors.js';
import { fromClickHouse, toClickHouse } from '../http/time.js';
import type { AgentRepo } from '../repos/agents.js';
import type { RoutingStore } from '../repos/routing.js';
import type { TimeOffRepo } from '../repos/time-off.js';
import { toEngineAgent, toEngineTimeOff } from './inputs.js';
import { toRows, type Trigger } from './rows.js';

export interface RoutingServiceDeps {
  agents: AgentRepo;
  timeOff: TimeOffRepo;
  store: RoutingStore;
  config: { config: RoutingConfig; json: string };
  /** Wall clock, for recorded_at (DL-12). */
  clock: () => DateTime;
}

export interface RoutedCase {
  decisionId: string;
  decision: Decision;
}

/**
 * #31: loads the inputs from ClickHouse, calls the pure engine and stores the result in
 * the order of data-model.md ("Writing a routing decision"). Business time is the case's
 * received time; recorded_at is the wall clock (DL-12).
 */
export function routingService(deps: RoutingServiceDeps) {
  const { agents, timeOff, store, config, clock } = deps;
  let configWritten = false;

  async function ensureConfig(): Promise<void> {
    if (configWritten) return;
    await store.writeConfig(config.config.hash, config.json, toClickHouse(clock()));
    configWritten = true;
  }

  async function routeCase(caseId: string, trigger: Trigger = 'CREATED'): Promise<RoutedCase> {
    const kase = await store.getCase(caseId);
    if (kase === undefined) throw notFound('Case');
    const criticality = await store.accountCriticality(kase.account_id);
    if (criticality === undefined) {
      throw new HttpError(409, 'CONFLICT', `Case ${caseId} has no live account`);
    }
    await ensureConfig();

    const receivedAt = fromClickHouse(kase.received_at);
    const at = toClickHouse(receivedAt);
    const agentRows = await agents.list({});
    const ids = agentRows.map((a) => a.agent_id);
    const offRows = ids.length
      ? await timeOff.listOverlapping(ids, at, toClickHouse(receivedAt.plus({ milliseconds: 1 })))
      : [];

    const decision = route({
      case: {
        caseId: kase.case_id,
        criticality,
        severity: kase.severity as 1 | 2 | 3,
        requiredSkills: kase.required_skills,
        receivedAt,
      },
      agents: agentRows.map(toEngineAgent),
      timeOff: offRows.map(toEngineTimeOff),
      loads: await store.loads(ids, at),
      config: config.config,
      now: receivedAt,
    });

    const rows = toRows(decision, {
      accountId: kase.account_id,
      trigger,
      recordedAt: toClickHouse(clock()),
      notified: false,
    });
    const id = rows.decision.decision_id;
    await store.writeCandidates(rows.candidates, `candidates:${id}`);
    await store.writeDecision(rows.decision, `decision:${id}`);
    return { decisionId: id, decision };
  }

  /** Routes every case that has no decision yet, oldest first, so loads build up in order. */
  async function routeUnrouted(log: (message: string) => void = () => undefined): Promise<number> {
    const ids = await store.unroutedCaseIds();
    for (const id of ids) await routeCase(id);
    if (ids.length > 0) log(`Routed ${String(ids.length)} case(s) that had no decision`);
    return ids.length;
  }

  return { routeCase, routeUnrouted };
}

export type RoutingService = ReturnType<typeof routingService>;
