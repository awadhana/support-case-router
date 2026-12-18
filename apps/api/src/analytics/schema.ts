import { DateTime } from 'luxon';
import { z } from 'zod';
import { toClickHouse } from '../http/time.js';

/** DL-34: both ends required, with an offset; `to` after `from`; no maximum length. */
export const rangeQuery = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  })
  .superRefine((q, ctx) => {
    if (DateTime.fromISO(q.to).toMillis() <= DateTime.fromISO(q.from).toMillis()) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'must be after from' });
    }
  });

/** The validated range as UTC, for the answer (ISO) and for ClickHouse. */
export function toRange(query: z.infer<typeof rangeQuery>) {
  const from = DateTime.fromISO(query.from).toUTC();
  const to = DateTime.fromISO(query.to).toUTC();
  return {
    iso: { from: from.toISO() ?? query.from, to: to.toISO() ?? query.to },
    from: toClickHouse(from),
    to: toClickHouse(to),
  };
}
