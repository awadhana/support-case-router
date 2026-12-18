import type { Decision, Notification } from '@scr/routing';
import { toClickHouse } from '../http/time.js';
import { uuidV5 } from '../import/uuid.js';
import type { DateTime } from 'luxon';

export interface NotificationRow {
  notification_id: string;
  decision_id: string;
  case_id: string;
  sent_at: string;
  channel: Notification['channel'];
  agent_id: string | null;
  urgent: boolean;
  payload: string;
  status: string;
}

export interface OutgoingMessage {
  channel: Notification['channel'];
  agentId: string | null;
  urgent: boolean;
  payload: {
    caseId: string;
    agentId: string | null;
    agentName: string | null;
    urgent: boolean;
    summary: string;
  };
}

/** Sends one message and returns its delivery status. */
export interface Notifier {
  send(message: OutgoingMessage): Promise<string>;
}

/** DL-29: in-process mock of the agent webhook and the escalation channel. No network call. */
export function mockNotifier(log: (message: string) => void = () => undefined): Notifier {
  return {
    send(message) {
      const to =
        message.channel === 'AGENT_WEBHOOK' ? (message.payload.agentName ?? '?') : 'escalations';
      log(
        `Mock ${message.channel}${message.urgent ? ' (urgent)' : ''} to ${to} for case ${message.payload.caseId}`,
      );
      return Promise.resolve('MOCKED');
    },
  };
}

/** Sends every notification the engine asked for (DL-09) and returns the rows to store. */
export async function sendAll(
  notifier: Notifier,
  decision: Decision,
  decisionId: string,
  sentAt: DateTime,
): Promise<NotificationRow[]> {
  const rows: NotificationRow[] = [];
  for (const n of decision.notifications) {
    const agentName = decision.candidates.find((c) => c.agentId === n.agentId)?.agentName ?? null;
    const payload = {
      caseId: decision.caseId,
      agentId: n.agentId,
      agentName,
      urgent: n.urgent,
      summary: decision.summary,
    };
    const status = await notifier.send({
      channel: n.channel,
      agentId: n.agentId,
      urgent: n.urgent,
      payload,
    });
    rows.push({
      notification_id: uuidV5(`notification:${decisionId}:${n.channel}:${n.agentId ?? ''}`),
      decision_id: decisionId,
      case_id: decision.caseId,
      sent_at: toClickHouse(sentAt),
      channel: n.channel,
      agent_id: n.agentId,
      urgent: n.urgent,
      payload: JSON.stringify(payload),
      status,
    });
  }
  return rows;
}
