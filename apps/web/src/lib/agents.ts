export interface WeeklyBlock {
  weekday: number;
  start: string;
  end: string;
}

/** One agent as `GET /api/agents` returns it. */
export interface AgentDto {
  id: string;
  name: string;
  email: string;
  level: string;
  region: string;
  timeZone: string;
  severities: number[];
  skills: Record<string, number>;
  weeklyHours: WeeklyBlock[];
  dataFlags: string[];
  version: number;
}

/** One agent in `GET /api/availability`. */
export interface AvailabilityAgent {
  id: string;
  name: string;
  level: string;
  region: string;
  timeZone: string;
  blocks: { start: string; end: string }[];
  timeOff: {
    id: string;
    agentId: string;
    startsAt: string;
    endsAt: string;
    note: string;
    version: number;
  }[];
}

export type ShiftState = 'ON_SHIFT' | 'ON_TIME_OFF' | 'OFF_SHIFT';
export const SHIFT_LABEL: Record<ShiftState, string> = {
  ON_SHIFT: 'On shift now',
  ON_TIME_OFF: 'On time off',
  OFF_SHIFT: 'Off shift',
};

const covers = (start: string, end: string, at: number) =>
  Date.parse(start) <= at && at < Date.parse(end);

/** Where an agent is at one instant, from the API's working blocks and time off. */
export function shiftState(agent: AvailabilityAgent | undefined, nowIso: string): ShiftState {
  const at = Date.parse(nowIso);
  if (agent === undefined) return 'OFF_SHIFT';
  if (agent.timeOff.some((t) => covers(t.startsAt, t.endsAt, at))) return 'ON_TIME_OFF';
  return agent.blocks.some((b) => covers(b.start, b.end, at)) ? 'ON_SHIFT' : 'OFF_SHIFT';
}

/** The strongest skills first, by level and then by name. */
export const topSkills = (skills: Record<string, number>, count: number): [string, number][] =>
  Object.entries(skills)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count);

const FLAGS: Record<string, { label: string; text: string }> = {
  TIME_ZONE_UNCONFIRMED: {
    label: 'Time zone unconfirmed',
    text: 'The export named no city time zone, so a matching one was chosen. Change the time zone to confirm it.',
  },
  NO_SEVERITIES: {
    label: 'No severities',
    text: 'The export listed no severities, so this agent is never assigned a case. Choose the severities to fix it.',
  },
  PROFICIENCY_CLAMPED: {
    label: 'Skill level adjusted',
    text: 'A skill level in the export was outside 1 to 5 and was set to the nearest limit. Change the skills to confirm them.',
  },
  TIME_OFF_DATES_SWAPPED: {
    label: 'Time off dates swapped',
    text: 'A time off entry ended before it started, so its dates were swapped. Remove the entry on the Availability screen if it is wrong.',
  },
};

/** A data-quality flag from the importer (DL-11, DL-31) as a short name and what to do. */
export const flagInfo = (flag: string): { label: string; text: string } =>
  FLAGS[flag] ?? { label: flag, text: 'The importer changed this profile. See the import report.' };

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** The agent form as the user fills it in. A skill at 0 means the agent does not have it. */
export interface AgentForm {
  name: string;
  email: string;
  level: string;
  region: string;
  timeZone: string;
  severities: number[];
  skills: Record<string, number>;
  weeklyHours: WeeklyBlock[];
}

export const EMPTY_AGENT: AgentForm = {
  name: '',
  email: '',
  level: 'L1',
  region: 'EMEA',
  timeZone: 'Europe/Berlin',
  severities: [3],
  skills: {},
  weeklyHours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '09:00', end: '17:00' })),
};

export const toAgentForm = (a: AgentDto): AgentForm => ({
  name: a.name,
  email: a.email,
  level: a.level,
  region: a.region,
  timeZone: a.timeZone,
  severities: [...a.severities],
  skills: { ...a.skills },
  weeklyHours: [...a.weeklyHours]
    .sort((x, y) => x.weekday - y.weekday || x.start.localeCompare(y.start))
    .map((h) => ({ ...h })),
});

export function validateAgentForm(form: AgentForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.name.trim() === '') errors.name = 'Enter a name.';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Enter an email address.';
  if (form.timeZone.trim() === '') errors.timeZone = 'Enter a time zone such as Europe/Berlin.';
  if (form.weeklyHours.length === 0) errors.weeklyHours = 'Add at least one working block.';
  else if (form.weeklyHours.some((h) => h.start === '' || h.end === '' || h.start === h.end)) {
    errors.weeklyHours = 'Every block needs a start and an end that differ.';
  }
  return errors;
}

/** The body for `POST` and `PUT /api/agents`; skills at 0 are left out. */
export const toAgentBody = (
  form: AgentForm,
  expectedVersion?: number,
): Record<string, unknown> => ({
  name: form.name.trim(),
  email: form.email.trim(),
  level: form.level,
  region: form.region,
  timeZone: form.timeZone.trim(),
  severities: [...form.severities].sort((a, b) => a - b),
  skills: Object.fromEntries(Object.entries(form.skills).filter(([, level]) => level > 0)),
  weeklyHours: form.weeklyHours,
  ...(expectedVersion === undefined ? {} : { expectedVersion }),
});
