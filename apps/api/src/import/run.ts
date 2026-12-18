import type { DateTime } from 'luxon';
import { SKILL_CATALOGUE } from './catalogue.js';
import { rawChecksum } from './files.js';
import { importRaw, type AgentRow, type RawFiles, type TimeOffRow } from './normalize.js';

export const RAW_EXPORT_IMPORT = 'raw_export';

export interface SkillRow {
  skill: string;
  label: string;
  updated_at: string;
  version: number;
  is_deleted: number;
}

/** Storage the import needs. Implemented in repos/, faked in unit tests. */
export interface ImportStore {
  isImported(name: string): Promise<boolean>;
  writeSkills(rows: SkillRow[]): Promise<void>;
  writeAgents(rows: AgentRow[]): Promise<void>;
  writeTimeOff(rows: TimeOffRow[]): Promise<void>;
  markImported(name: string, checksum: string, rows: number): Promise<void>;
}

/**
 * Imports the raw export once. The completion marker is written last, so an import that
 * crashes halfway runs again on the next start. Rows have stable ids and version 1, so the
 * repeat replaces them under FINAL instead of duplicating, and never beats a later UI edit.
 */
export async function importRawExport(
  store: ImportStore,
  files: RawFiles,
  now: DateTime,
  log: (message: string) => void = () => undefined,
): Promise<boolean> {
  if (await store.isImported(RAW_EXPORT_IMPORT)) {
    log('Raw export already imported');
    return false;
  }
  const result = importRaw(files, now);
  const updatedAt = result.agents[0]?.updated_at ?? now.toUTC().toFormat('yyyy-MM-dd HH:mm:ss.SSS');
  await store.writeSkills(
    SKILL_CATALOGUE.map((s) => ({ ...s, updated_at: updatedAt, version: 1, is_deleted: 0 })),
  );
  await store.writeAgents(result.agents);
  await store.writeTimeOff(result.timeOff);
  await store.markImported(
    RAW_EXPORT_IMPORT,
    rawChecksum(files),
    result.agents.length + result.timeOff.length,
  );
  log(
    `Imported ${String(result.agents.length)} agents, ${String(result.timeOff.length)} time-off rows, ${String(SKILL_CATALOGUE.length)} skills (${String(result.changes.length)} changes, see docs/import-report.md)`,
  );
  return true;
}
