import type { DateTime } from 'luxon';

export interface Rankable {
  agentId: string;
  email: string;
  skillTotal: number;
  assignments7d: number;
  lastAssignedAt: DateTime | null;
}

const lastAssignedMs = (c: Rankable): number =>
  c.lastAssignedAt === null ? Number.NEGATIVE_INFINITY : c.lastAssignedAt.toMillis();

function compare(a: Rankable, b: Rankable): number {
  if (a.skillTotal !== b.skillTotal) return b.skillTotal - a.skillTotal;
  if (a.assignments7d !== b.assignments7d) return a.assignments7d - b.assignments7d;
  if (lastAssignedMs(a) !== lastAssignedMs(b)) return lastAssignedMs(a) - lastAssignedMs(b);
  if (a.email !== b.email) return a.email < b.email ? -1 : 1;
  return 0;
}

/**
 * Best first: highest whole-number skill total (DL-19), then fewest assignments in the
 * last 7 days, then least recently assigned (never assigned first), then email A-Z (DL-07).
 */
export function rank<T extends Rankable>(candidates: readonly T[]): T[] {
  return [...candidates].sort(compare);
}
