import type { DateTime } from 'luxon';
import type { Agent } from './types.js';

export interface Interval {
  start: DateTime;
  end: DateTime;
}

/**
 * The agent's working blocks that overlap [from, to), in UTC and clipped to the range.
 * Same rules as isWorkingAt: local weekly hours in the agent's zone, [start, end), and an
 * overnight block belongs to the day it starts (DL-03, DL-15). Used by the availability screen.
 */
export function workingBlocks(agent: Agent, from: DateTime, to: DateTime): Interval[] {
  const blocks: Interval[] = [];
  // Start a day early so an overnight block that began yesterday is included.
  let day = from.setZone(agent.timeZone).startOf('day').minus({ days: 1 });
  const lastDay = to.setZone(agent.timeZone).startOf('day');
  while (day <= lastDay) {
    for (const h of agent.weeklyHours) {
      if (h.weekday !== day.weekday) continue;
      const start = day.set({ hour: Math.floor(h.startMinute / 60), minute: h.startMinute % 60 });
      const endDay = h.endMinute > h.startMinute ? day : day.plus({ days: 1 });
      const end = endDay.set({ hour: Math.floor(h.endMinute / 60), minute: h.endMinute % 60 });
      const clippedStart = start < from ? from : start;
      const clippedEnd = end > to ? to : end;
      if (clippedStart < clippedEnd) {
        blocks.push({ start: clippedStart.toUTC(), end: clippedEnd.toUTC() });
      }
    }
    day = day.plus({ days: 1 });
  }
  return blocks.sort((a, b) => a.start.toMillis() - b.start.toMillis());
}
