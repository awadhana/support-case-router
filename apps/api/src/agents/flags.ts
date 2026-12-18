import type { AgentRow } from '../import/normalize.js';

/** The one importer flag that is about time off, not a profile field (D2). */
export const TIME_OFF_DATES_SWAPPED = 'TIME_OFF_DATES_SWAPPED';

const sameSeverities = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

const sameSkills = (a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
};

/** DL-31: the profile field each importer flag is about, and whether an edit changed it. */
const FIELD_CHANGED: Record<string, (before: AgentRow, after: AgentRow) => boolean> = {
  // Zone names are accepted in any letter case, so `europe/berlin` is not another zone.
  TIME_ZONE_UNCONFIRMED: (before, after) =>
    before.time_zone.toLowerCase() !== after.time_zone.toLowerCase(),
  NO_SEVERITIES: (before, after) => !sameSeverities(before.severities, after.severities),
  PROFICIENCY_CLAMPED: (before, after) => !sameSkills(before.skills, after.skills),
};

/**
 * The flags an agent keeps after an edit (DL-31). A flag is cleared once a manager has
 * changed the field it is about; saving that field unchanged keeps it. Flags are only
 * ever removed here: the importer is the one place that sets them (DL-11).
 */
export function flagsAfterEdit(before: AgentRow, after: AgentRow): string[] {
  return before.data_flags.filter((flag) => !(FIELD_CHANGED[flag]?.(before, after) ?? false));
}
