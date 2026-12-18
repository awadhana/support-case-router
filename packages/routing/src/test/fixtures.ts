import { DateTime } from 'luxon';
import type { Agent, CaseInput, RoutingConfig, WeeklyHours } from '../types.js';

/** A UTC instant from an ISO string. */
export const utc = (iso: string): DateTime => DateTime.fromISO(iso, { zone: 'utc' });

const minute = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Weekly blocks for ISO weekdays `days` (1 = Monday), e.g. hours([1, 2, 3, 4, 5], '09:00', '17:00'). */
export function hours(days: readonly number[], start: string, end: string): WeeklyHours[] {
  return days.map((weekday) => ({ weekday, startMinute: minute(start), endMinute: minute(end) }));
}

export const MON_FRI = [1, 2, 3, 4, 5] as const;

/** An AMER L1 in New York, Mon-Fri 09:00-17:00, every severity, no skills, unless overridden. */
export function agent(overrides: Partial<Agent> & Pick<Agent, 'id'>): Agent {
  return {
    name: overrides.id,
    email: `${overrides.id}@example.com`,
    level: 'L1',
    region: 'AMER',
    timeZone: 'America/New_York',
    severities: [1, 2, 3],
    skills: {},
    weeklyHours: hours(MON_FRI, '09:00', '17:00'),
    ...overrides,
  };
}

/** A criticality-2, Sev-3 ingestion case on Monday 2027-03-15 15:00Z, unless overridden. */
export function kase(overrides: Partial<CaseInput> = {}): CaseInput {
  return {
    caseId: 'T1',
    criticality: 2,
    severity: 3,
    requiredSkills: ['ingestion'],
    receivedAt: utc('2027-03-15T15:00:00Z'),
    ...overrides,
  };
}

export const CONFIG: RoutingConfig = { hash: 'test-config-hash', emeaL1Sev2CutoffMinute: 15 * 60 };
