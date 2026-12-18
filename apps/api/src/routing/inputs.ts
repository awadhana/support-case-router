import type { Agent, TimeOff } from '@scr/routing';
import type { AgentRow, TimeOffRow } from '../import/normalize.js';
import { fromClickHouse } from '../http/time.js';

/** A stored agent row as the routing engine's input. */
export const toEngineAgent = (row: AgentRow): Agent => ({
  id: row.agent_id,
  name: row.name,
  email: row.email,
  level: row.level,
  region: row.region,
  timeZone: row.time_zone,
  severities: row.severities,
  skills: row.skills,
  weeklyHours: row.weekly_hours.map((h) => ({
    weekday: h.weekday,
    startMinute: h.start_minute,
    endMinute: h.end_minute,
  })),
});

/** A stored time-off row as the routing engine's input. */
export const toEngineTimeOff = (row: TimeOffRow): TimeOff => ({
  agentId: row.agent_id,
  startsAt: fromClickHouse(row.starts_at),
  endsAt: fromClickHouse(row.ends_at),
});
