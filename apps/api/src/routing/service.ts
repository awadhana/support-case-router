import { notificationsFor, route, type Decision, type RoutingConfig } from '@scr/routing';
import type { DateTime } from 'luxon';
import { HttpError, notFound } from '../http/errors.js';
import { fromClickHouse, toClickHouse } from '../http/time.js';
import type { AgentRepo } from '../repos/agents.js';
import type { RoutingStore } from '../repos/routing.js';
import type { TimeOffRepo } from '../repos/time-off.js';
import { sendAll, type Notifier } from '../notifications/notifier.js';
import { toEngineAgent, toEngineTimeOff } from './inputs.js';
import { toRows, type Trigger } from './rows.js';

export interface RoutingServiceDeps {
  agents: AgentRepo;
  timeOff: TimeOffRepo;
  store: RoutingStore;
  config: { config: RoutingConfig; json: string };
  notifier: Notifier;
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
 * received time; recorded_at is the wall clock (DL-12). Notifications are sent last (#32).
 */
export function routingService(deps: RoutingServiceDeps) {
  const { agents, timeOff, store, config, notifier, clock } = deps;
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
      notified: decision.notifications.length > 0,
    });
    const id = rows.decision.decision_id;
    await store.writeCandidates(rows.candidates, `candidates:${id}`);
    await store.writeDecision(rows.decision, `decision:${id}`);
    // #32: notifications go out after the decision is stored (data-model.md, step 5).
    const sent = await sendAll(
      notifier,
      {
        decisionId: id,
        caseId: decision.caseId,
        summary: decision.summary,
        winnerName: decision.candidates.find((c) => c.won)?.agentName ?? null,
        notifications: decision.notifications,
      },
      clock(),
    );
    if (sent.length > 0) await store.writeNotifications(sent, `notifications:${id}`);
    return { decisionId: id, decision };
  }

  /**
   * #60, DL-32: a crash between the decision and its notification leaves a decision marked
   * notified with nothing stored as sent. This sends those, oldest first. Each is rebuilt
   * from the stored decision with the engine's own rule and keeps its id and token. Delivery
   * is therefore at least once, and the id in the message lets a receiver drop the repeat.
   */
  async function resendMissingNotifications(
    log: (message: string) => void = () => undefined,
  ): Promise<number> {
    let count = 0;
    for (const d of await store.decisionsMissingNotifications()) {
      const sent = await sendAll(
        notifier,
        {
          decisionId: d.decision_id,
          caseId: d.case_id,
          summary: d.summary,
          winnerName: d.winner_name,
          notifications: notificationsFor(
            { criticality: d.criticality, severity: d.severity as 1 | 2 | 3 },
            d.winner_agent_id,
          ),
        },
        clock(),
      );
      if (sent.length > 0) await store.writeNotifications(sent, `notifications:${d.decision_id}`);
      count += sent.length;
    }
    if (count > 0) log(`Re-sent ${String(count)} notification(s) that were never stored`);
    return count;
  }

  /**
   * Routes every case that has no decision yet, oldest first, so loads build up in order.
   * A case that cannot be routed is logged and left NOT_ROUTED, so one case never stops the
   * API from starting (#61, DL-37). Returns how many were routed.
   */
  async function routeUnrouted(log: (message: string) => void = () => undefined): Promise<number> {
    let routed = 0;
    for (const id of await store.unroutedCaseIds()) {
      try {
        await routeCase(id);
        routed += 1;
      } catch (error) {
        log(
          `Could not route case ${id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    if (routed > 0) log(`Routed ${String(routed)} case(s) that had no decision`);
    return routed;
  }

  return { routeCase, routeUnrouted, resendMissingNotifications };
}

export type RoutingService = ReturnType<typeof routingService>;
