/** Text for every status the UI shows, so colour is never the only signal (DL-38). */
export const severityLabel = (severity: number): string => `Sev-${String(severity)}`;

export const levelLabel = (level: string): string => level;

const OUTCOMES: Record<string, string> = {
  ASSIGNED: 'Assigned',
  ESCALATED: 'Escalated',
  NOT_ROUTED: 'Not routed',
};
export const outcomeLabel = (outcome: string | null): string =>
  OUTCOMES[outcome ?? 'NOT_ROUTED'] ?? 'Not routed';

/** Criticality 0 means the account has none set (DL-02), which reads better as words. */
export const criticalityLabel = (criticality: number | null): string =>
  criticality === null || criticality === 0
    ? 'Not specified'
    : `Criticality ${String(criticality)}`;
