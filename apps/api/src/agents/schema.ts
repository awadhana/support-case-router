import { IANAZone } from 'luxon';
import { z } from 'zod';
import { SKILLS } from '../import/catalogue.js';
import type { AgentRow } from '../import/normalize.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'must be HH:MM, 00:00-23:59' });
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toHhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const agentInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().transform((e) => e.toLowerCase()),
  level: z.enum(['L1', 'L2', 'L3']),
  region: z.enum(['AMER', 'EMEA', 'APAC']),
  timeZone: z.string().refine((tz) => tz.includes('/') && IANAZone.isValidZone(tz), {
    error: 'must be an IANA city zone such as Europe/Berlin',
  }),
  severities: z
    .array(z.union([z.literal(1), z.literal(2), z.literal(3)]))
    .refine((s) => new Set(s).size === s.length, { error: 'must not repeat a severity' }),
  skills: z.record(z.string(), z.int().min(1).max(5)).superRefine((skills, ctx) => {
    for (const skill of Object.keys(skills)) {
      if (!SKILLS.has(skill)) {
        ctx.addIssue({ code: 'custom', path: [skill], message: 'is not in the skill catalogue' });
      }
    }
  }),
  weeklyHours: z
    .array(
      z
        .object({ weekday: z.int().min(1).max(7), start: hhmm, end: hhmm })
        .refine((h) => h.start !== h.end, { error: 'start and end must differ' }),
    )
    .min(1),
});
export type AgentInput = z.infer<typeof agentInput>;

export const agentUpdate = agentInput.extend({ expectedVersion: z.int().min(1) });
export const expectedVersionQuery = z.object({ expectedVersion: z.coerce.number().int().min(1) });
export const idParams = z.object({ id: z.uuid() });
export const agentFilter = z.object({
  q: z.string().trim().max(200).optional(),
  level: z.enum(['L1', 'L2', 'L3']).optional(),
  region: z.enum(['AMER', 'EMEA', 'APAC']).optional(),
  skill: z.string().optional(),
});

export interface AgentDto {
  id: string;
  name: string;
  email: string;
  level: 'L1' | 'L2' | 'L3';
  region: 'AMER' | 'EMEA' | 'APAC';
  timeZone: string;
  severities: number[];
  skills: Record<string, number>;
  weeklyHours: { weekday: number; start: string; end: string }[];
  dataFlags: string[];
  version: number;
  updatedAt: string;
}

export function toDto(row: AgentRow, updatedAtIso: string): AgentDto {
  return {
    id: row.agent_id,
    name: row.name,
    email: row.email,
    level: row.level,
    region: row.region,
    timeZone: row.time_zone,
    severities: [...row.severities],
    skills: { ...row.skills },
    weeklyHours: row.weekly_hours.map((h) => ({
      weekday: h.weekday,
      start: toHhmm(h.start_minute),
      end: toHhmm(h.end_minute),
    })),
    dataFlags: row.data_flags,
    version: row.version,
    updatedAt: updatedAtIso,
  };
}

/** The stored row for an input; id, flags and version come from the caller. */
export function toRow(
  input: AgentInput,
  base: { agentId: string; dataFlags: string[]; version: number; updatedAt: string },
): AgentRow {
  return {
    agent_id: base.agentId,
    email: input.email,
    name: input.name,
    level: input.level,
    region: input.region,
    time_zone: input.timeZone,
    severities: [...input.severities].sort(),
    skills: input.skills,
    weekly_hours: input.weeklyHours.map((h) => ({
      weekday: h.weekday,
      start_minute: toMinutes(h.start),
      end_minute: toMinutes(h.end),
    })),
    data_flags: base.dataFlags,
    updated_at: base.updatedAt,
    version: base.version,
    is_deleted: 0,
  };
}
