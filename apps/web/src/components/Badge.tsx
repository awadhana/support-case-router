import type { ReactNode } from 'react';
import { criticalityLabel, levelLabel, outcomeLabel, severityLabel } from '../lib/labels.js';

type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger';

const TONES: Record<Tone, string> = {
  neutral: 'bg-canvas text-ink-soft border-line',
  info: 'bg-info-soft text-info border-transparent',
  ok: 'bg-ok-soft text-ok border-transparent',
  warn: 'bg-warn-soft text-warn border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
};

/** A small label. The text always says the status; the colour only supports it (DL-38). */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-small font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const SEVERITY_TONE: Record<number, Tone> = { 1: 'danger', 2: 'warn', 3: 'neutral' };
export const SeverityBadge = ({ severity }: { severity: number }) => (
  <Badge tone={SEVERITY_TONE[severity] ?? 'neutral'}>{severityLabel(severity)}</Badge>
);

export const LevelBadge = ({ level }: { level: string }) => (
  <Badge tone="info">{levelLabel(level)}</Badge>
);

const OUTCOME_TONE: Record<string, Tone> = { ASSIGNED: 'ok', ESCALATED: 'danger' };
export const OutcomeBadge = ({ outcome }: { outcome: string | null }) => (
  <Badge tone={OUTCOME_TONE[outcome ?? ''] ?? 'warn'}>{outcomeLabel(outcome)}</Badge>
);

export const CriticalityBadge = ({ criticality }: { criticality: number | null }) => (
  <Badge tone={criticality !== null && criticality >= 4 ? 'warn' : 'neutral'}>
    {criticalityLabel(criticality)}
  </Badge>
);
