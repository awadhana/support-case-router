import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RawFiles } from './normalize.js';

/** seed/raw at the repo root, from both src/ (tests) and dist/ (container). */
export const SEED_RAW_DIR = fileURLToPath(new URL('../../../../seed/raw/', import.meta.url));
export const REPORT_PATH = fileURLToPath(
  new URL('../../../../docs/import-report.md', import.meta.url),
);

export async function readRawFiles(dir: string = SEED_RAW_DIR): Promise<RawFiles> {
  const [agentsCsv, timeOffCsv] = await Promise.all([
    readFile(join(dir, 'agents.csv'), 'utf8'),
    readFile(join(dir, 'time_off.csv'), 'utf8'),
  ]);
  return { agentsCsv, timeOffCsv };
}

/** Line-ending independent checksum of the raw files, recorded with the import. */
export function rawChecksum(files: RawFiles): string {
  const norm = (s: string) => s.replace(/\r\n?/g, '\n');
  return createHash('sha256')
    .update(norm(files.agentsCsv))
    .update('\0')
    .update(norm(files.timeOffCsv))
    .digest('hex');
}
