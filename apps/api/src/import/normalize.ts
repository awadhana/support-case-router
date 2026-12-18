import { DateTime, IANAZone } from 'luxon';
import { z } from 'zod';
import { parseCsv, toRecords } from './csv.js';
import { SKILL_ALIASES, SKILLS, ZONE_ALIASES } from './catalogue.js';
import { uuidV5 } from './uuid.js';

export const AGENT_HEADER = [
  'Name',
  'Email',
  'Region',
  'Time zone',
  'Level',
  'Severities',
  'Working hours',
  'Skills',
] as const;
export const TIME_OFF_HEADER = ['Email', 'Start', 'End', 'Note'] as const;

export type Rule = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7' | 'D8' | 'D9' | 'D10';

/** One change the importer made, for docs/import-report.md. */
export interface Change {
  file: 'agents.csv' | 'time_off.csv';
  row: number;
  agent: string;
  field: string;
  raw: string;
  stored: string;
  rule: Rule;
}

export interface WeeklyHours {
  weekday: number;
  start_minute: number;
  end_minute: number;
}

export interface AgentRow {
  agent_id: string;
  email: string;
  name: string;
  level: 'L1' | 'L2' | 'L3';
  region: 'AMER' | 'EMEA' | 'APAC';
  time_zone: string;
  severities: number[];
  skills: Record<string, number>;
  weekly_hours: WeeklyHours[];
  data_flags: string[];
  updated_at: string;
  version: number;
  is_deleted: number;
}

export interface TimeOffRow {
  time_off_id: string;
  agent_id: string;
  starts_at: string;
  ends_at: string;
  source_start: string;
  source_end: string;
  source_zone: string;
  note: string;
  updated_at: string;
  version: number;
  is_deleted: number;
}

export interface ImportResult {
  agents: AgentRow[];
  timeOff: TimeOffRow[];
  changes: Change[];
}

export class ImportError extends Error {
  constructor(readonly problems: string[]) {
    super(`Raw export has problems the importer does not fix:\n- ${problems.join('\n- ')}`);
  }
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const CH_FORMAT = 'yyyy-MM-dd HH:mm:ss.SSS';
const toClickHouse = (dt: DateTime) => dt.toUTC().toFormat(CH_FORMAT);

/** Final shape check after the fixes. Anything failing here is a problem nobody planned for. */
const agentSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  level: z.enum(['L1', 'L2', 'L3']),
  region: z.enum(['AMER', 'EMEA', 'APAC']),
  time_zone: z.string().refine((zone) => zone.includes('/') && IANAZone.isValidZone(zone), {
    error: 'must be an IANA city zone such as Europe/Berlin',
  }),
  severities: z.array(z.int().min(1).max(3)),
  skills: z.record(z.string(), z.int().min(1).max(5)).superRefine((skills, ctx) => {
    for (const skill of Object.keys(skills)) {
      if (!SKILLS.has(skill)) {
        ctx.addIssue({ code: 'custom', path: [skill], message: 'is not in the skill catalogue' });
      }
    }
  }),
  weekly_hours: z
    .array(
      z.object({
        weekday: z.int().min(1).max(7),
        start_minute: z.int().min(0).max(1439),
        end_minute: z.int().min(0).max(1439),
      }),
    )
    .min(1),
});

/** "Mon-Fri 09:00-17:00" or "Sun-Thu 10:00-19:00" into ISO weekdays (1 = Mon) and local minutes. */
export function parseWorkingHours(value: string): WeeklyHours[] {
  const m = /^(\w{3})-(\w{3}) (\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(value.trim());
  const from = WEEKDAYS.indexOf(m?.[1] as (typeof WEEKDAYS)[number]);
  const to = WEEKDAYS.indexOf(m?.[2] as (typeof WEEKDAYS)[number]);
  if (!m || from < 0 || to < 0) throw new Error(`unreadable working hours "${value}"`);
  const start = Number(m[3]) * 60 + Number(m[4]);
  const end = Number(m[5]) * 60 + Number(m[6]);
  const days: number[] = [];
  for (let d = from; ; d = (d + 1) % 7) {
    days.push(d + 1);
    if (d === to) break;
  }
  return days.map((weekday) => ({ weekday, start_minute: start, end_minute: end }));
}

/** D10: "sev1", "Sev-1" and similar into 1-3. */
export function parseSeverity(value: string): number {
  const m = /^sev-?([1-3])$/i.exec(value.trim());
  if (!m) throw new Error(`unreadable severity "${value}"`);
  return Number(m[1]);
}

const splitList = (value: string) =>
  value
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v !== '');

interface ParsedTime {
  dt: DateTime;
  dateOnly: boolean;
}

function parseLocal(value: string, zone: string): ParsedTime {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const dt = DateTime.fromISO(value, { zone });
  if (!dt.isValid) throw new Error(`unreadable date "${value}"`);
  return { dt, dateOnly };
}

export interface RawFiles {
  agentsCsv: string;
  timeOffCsv: string;
}

/**
 * Turns the raw export into clean rows, applying D1-D10 from docs/decision-log.md.
 * Pure: no I/O, and `now` is an input. Throws ImportError for anything else wrong.
 */
export function importRaw(files: RawFiles, now: DateTime): ImportResult {
  const updatedAt = toClickHouse(now);
  const changes: Change[] = [];
  const problems: string[] = [];
  const agents: AgentRow[] = [];

  toRecords(parseCsv(files.agentsCsv), AGENT_HEADER).forEach((rec, i) => {
    const row = i + 2;
    const name = rec.Name ?? '';
    const change = (field: string, raw: string, stored: string, rule: Rule) =>
      changes.push({ file: 'agents.csv', row, agent: name, field, raw, stored, rule });
    const flags: string[] = [];
    try {
      const rawEmail = (rec.Email ?? '').trim();
      const email = rawEmail.toLowerCase();
      if (email !== rawEmail) change('Email', rawEmail, email, 'D1');

      const rawZone = (rec['Time zone'] ?? '').trim();
      const timeZone = ZONE_ALIASES[rawZone] ?? rawZone;
      if (timeZone !== rawZone) {
        change('Time zone', rawZone, timeZone, 'D5');
        flags.push('TIME_ZONE_UNCONFIRMED');
      }

      const rawSeverities = rec.Severities ?? '';
      const severities = splitList(rawSeverities).map(parseSeverity);
      if (severities.length === 0) {
        change('Severities', '(empty)', '[] never eligible', 'D6');
        flags.push('NO_SEVERITIES');
      } else {
        change('Severities', rawSeverities, `[${severities.join(', ')}]`, 'D10');
      }

      const skills: Record<string, number> = {};
      for (const item of splitList(rec.Skills ?? '')) {
        const [rawSkill = '', rawLevel = ''] = item.split(':').map((s) => s.trim());
        const skill = SKILL_ALIASES[rawSkill] ?? rawSkill;
        if (skill !== rawSkill) change('Skills', item, `${skill}:${rawLevel}`, 'D3');
        let level = Number(rawLevel);
        if (Number.isInteger(level) && level > 5) {
          change('Skills', item, `${skill}:5`, 'D4');
          flags.push('PROFICIENCY_CLAMPED');
          level = 5;
        }
        skills[skill] = level;
      }

      const rawHours = rec['Working hours'] ?? '';
      const weeklyHours = parseWorkingHours(rawHours);
      const first = weeklyHours[0];
      if (first && first.end_minute <= first.start_minute) {
        change('Working hours', rawHours, 'overnight shift, belongs to the day it starts', 'D9');
      }

      const candidate = {
        email,
        name,
        level: rec.Level,
        region: rec.Region,
        time_zone: timeZone,
        severities,
        skills,
        weekly_hours: weeklyHours,
      };
      const parsed = agentSchema.safeParse(candidate);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          problems.push(
            `agents.csv row ${String(row)} (${name}): ${issue.path.join('.')} ${issue.message}`,
          );
        }
        return;
      }
      agents.push({
        agent_id: uuidV5(`agent:${email}`),
        ...parsed.data,
        data_flags: flags,
        updated_at: updatedAt,
        version: 1,
        is_deleted: 0,
      });
    } catch (err) {
      problems.push(`agents.csv row ${String(row)} (${name}): ${(err as Error).message}`);
    }
  });

  const byEmail = new Map(agents.map((a) => [a.email, a]));
  const timeOff: TimeOffRow[] = [];

  toRecords(parseCsv(files.timeOffCsv), TIME_OFF_HEADER).forEach((rec, i) => {
    const row = i + 2;
    const rawEmail = (rec.Email ?? '').trim();
    const agent = byEmail.get(rawEmail.toLowerCase());
    if (!agent) {
      problems.push(`time_off.csv row ${String(row)}: no agent with email ${rawEmail}`);
      return;
    }
    const change = (field: string, raw: string, stored: string, rule: Rule) =>
      changes.push({ file: 'time_off.csv', row, agent: agent.name, field, raw, stored, rule });
    try {
      const rawStart = (rec.Start ?? '').trim();
      const rawEnd = (rec.End ?? '').trim();
      let start = parseLocal(rawStart, agent.time_zone);
      let end = parseLocal(rawEnd, agent.time_zone);
      if (start.dateOnly !== end.dateOnly)
        throw new Error('start and end mix date-only and date-time');

      if (end.dt < start.dt) {
        [start, end] = [end, start];
        change('Start/End', `${rawStart} to ${rawEnd}`, `${rawEnd} to ${rawStart}`, 'D2');
        if (!agent.data_flags.includes('TIME_OFF_DATES_SWAPPED'))
          agent.data_flags.push('TIME_OFF_DATES_SWAPPED');
      }

      // DL-04: date-only rows are whole local days, end inclusive. Times are agent-local.
      const startsAt = start.dateOnly ? start.dt.startOf('day') : start.dt;
      const endsAt = end.dateOnly ? end.dt.plus({ days: 1 }).startOf('day') : end.dt;
      const stored = `${toClickHouse(startsAt)} to ${toClickHouse(endsAt)} UTC`;
      change(
        'Start/End',
        `${start.dt.toISODate() ?? ''}${start.dateOnly ? '' : start.dt.toFormat("'T'HH:mm")} to ${end.dt.toISODate() ?? ''}${end.dateOnly ? '' : end.dt.toFormat("'T'HH:mm")} ${agent.time_zone}`,
        stored,
        start.dateOnly ? 'D7' : 'D8',
      );

      timeOff.push({
        time_off_id: uuidV5(`time_off:${agent.email}:${rawStart}:${rawEnd}:${rec.Note ?? ''}`),
        agent_id: agent.agent_id,
        starts_at: toClickHouse(startsAt),
        ends_at: toClickHouse(endsAt),
        source_start: rawStart,
        source_end: rawEnd,
        source_zone: agent.time_zone,
        note: (rec.Note ?? '').trim(),
        updated_at: updatedAt,
        version: 1,
        is_deleted: 0,
      });
    } catch (err) {
      problems.push(`time_off.csv row ${String(row)} (${agent.name}): ${(err as Error).message}`);
    }
  });

  if (problems.length > 0) throw new ImportError(problems);
  return { agents, timeOff, changes };
}
