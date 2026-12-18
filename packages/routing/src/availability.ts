import type { DateTime } from 'luxon';
import type { Agent, TimeOff } from './types.js';

const MS_PER_MINUTE = 60_000;
const nextWeekday = (weekday: number): number => (weekday % 7) + 1;

/** Is the agent inside one of their weekly blocks at `at`, in their own zone (DL-03, DL-15)? */
export function isWorkingAt(agent: Agent, at: DateTime): boolean {
  const local = at.setZone(agent.timeZone);
  const msOfDay = ((local.hour * 60 + local.minute) * 60 + local.second) * 1000 + local.millisecond;
  return agent.weeklyHours.some((block) => {
    const start = block.startMinute * MS_PER_MINUTE;
    const end = block.endMinute * MS_PER_MINUTE;
    if (end > start) return local.weekday === block.weekday && msOfDay >= start && msOfDay < end;
    // Overnight: the evening part on the start day, the early part on the next day (D9).
    return (
      (local.weekday === block.weekday && msOfDay >= start) ||
      (local.weekday === nextWeekday(block.weekday) && msOfDay < end)
    );
  });
}

/** Is `at` inside any of the agent's [start, end) time-off rows (DL-04)? */
export function isOnTimeOff(agentId: string, timeOff: readonly TimeOff[], at: DateTime): boolean {
  const t = at.toMillis();
  return timeOff.some(
    (row) => row.agentId === agentId && row.startsAt.toMillis() <= t && t < row.endsAt.toMillis(),
  );
}

/** Agent's local wall time for the record, e.g. "Mon 2027-03-15 08:30 America/Denver". */
export function localTimeLabel(agent: Agent, at: DateTime): string {
  const local = at.setZone(agent.timeZone).setLocale('en-US');
  return `${local.toFormat('ccc yyyy-MM-dd HH:mm')} ${agent.timeZone}`;
}
