import { DateTime } from 'luxon';
import { z } from 'zod';
import type { TimeOffRow } from '../import/normalize.js';
import { toIso } from '../http/time.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const instantOrDate = z.union([
  z.string().regex(DATE, { error: 'must be YYYY-MM-DD or an ISO time with an offset' }),
  z.iso.datetime({ offset: true, error: 'must be YYYY-MM-DD or an ISO time with an offset' }),
]);

export const timeOffInput = z
  .object({
    agentId: z.uuid(),
    start: instantOrDate,
    end: instantOrDate,
    note: z.string().trim().max(500).default(''),
  })
  .refine((t) => DATE.test(t.start) === DATE.test(t.end), {
    error: 'start and end must both be dates or both be times',
    path: ['end'],
  });
export type TimeOffInput = z.infer<typeof timeOffInput>;

/**
 * DL-27: whole dates are local days in the agent's zone, end date included (DL-04);
 * times keep their own offset. Returns the UTC [start, end), or null if empty or reversed.
 */
export function toUtcRange(
  input: Pick<TimeOffInput, 'start' | 'end'>,
  timeZone: string,
): { start: DateTime; end: DateTime } | null {
  const dates = DATE.test(input.start);
  const start = dates
    ? DateTime.fromISO(input.start, { zone: timeZone }).startOf('day')
    : DateTime.fromISO(input.start, { setZone: true });
  const end = dates
    ? DateTime.fromISO(input.end, { zone: timeZone }).startOf('day').plus({ days: 1 })
    : DateTime.fromISO(input.end, { setZone: true });
  if (!start.isValid || !end.isValid || start >= end) return null;
  return { start: start.toUTC(), end: end.toUTC() };
}

/**
 * True for a row the importer stored with its start and end swapped (D2): the raw values it
 * kept are in reverse order. Compared as instants in the row's zone, so offsets do not matter.
 */
export function datesWereSwapped(
  row: Pick<TimeOffRow, 'source_start' | 'source_end' | 'source_zone'>,
): boolean {
  const start = DateTime.fromISO(row.source_start, { zone: row.source_zone });
  const end = DateTime.fromISO(row.source_end, { zone: row.source_zone });
  return start.isValid && end.isValid && end < start;
}

export interface TimeOffDto {
  id: string;
  agentId: string;
  startsAt: string;
  endsAt: string;
  note: string;
  version: number;
}

export const toDto = (row: TimeOffRow): TimeOffDto => ({
  id: row.time_off_id,
  agentId: row.agent_id,
  startsAt: toIso(row.starts_at),
  endsAt: toIso(row.ends_at),
  note: row.note,
  version: row.version,
});

export const availabilityQuery = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    region: z.enum(['AMER', 'EMEA', 'APAC']).optional(),
  })
  .superRefine((q, ctx) => {
    const span = DateTime.fromISO(q.to).toMillis() - DateTime.fromISO(q.from).toMillis();
    if (span <= 0) ctx.addIssue({ code: 'custom', path: ['to'], message: 'must be after from' });
    else if (span > 14 * 24 * 60 * 60 * 1000) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'range must be at most 14 days' });
    }
  });
