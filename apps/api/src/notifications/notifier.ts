import type { Notification } from '@scr/routing';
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
    /** The same on every send of this notification, so its receiver can drop a repeat (DL-32). */
    notificationId: string;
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

/** What one decision has to send. Built from a fresh decision, or from a stored one (DL-32). */
export interface PendingNotifications {
  decisionId: string;
  caseId: string;
  summary: string;
  /** Name snapshot of the winning agent; null for an escalation. */
  winnerName: string | null;
  /** From the engine's rule (DL-09). */
  notifications: readonly Notification[];
}

/**
 * Sends every notification a decision asks for (DL-09) and returns the rows to store. The
 * notification id depends only on the decision, the channel and the agent, so sending the
 * same decision again gives the same id. It goes out in the message and is the row's id.
 */
export async function sendAll(
  notifier: Notifier,
  pending: PendingNotifications,
  sentAt: DateTime,
): Promise<NotificationRow[]> {
  const { decisionId } = pending;
  const rows: NotificationRow[] = [];
  for (const n of pending.notifications) {
    const id = uuidV5(`notification:${decisionId}:${n.channel}:${n.agentId ?? ''}`);
    const payload = {
      notificationId: id,
      caseId: pending.caseId,
      agentId: n.agentId,
      agentName: n.agentId === null ? null : pending.winnerName,
      urgent: n.urgent,
      summary: pending.summary,
    };
    const status = await notifier.send({
      channel: n.channel,
      agentId: n.agentId,
      urgent: n.urgent,
      payload,
    });
    rows.push({
      notification_id: id,
      decision_id: decisionId,
      case_id: pending.caseId,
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
