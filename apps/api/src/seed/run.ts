import type { DateTime } from 'luxon';
import { toRows, type AccountRow, type CaseRow, type SeedData } from './seed.js';

export const SEED_IMPORT = 'seed_v1';

export interface SeedStore {
  isImported(name: string): Promise<boolean>;
  writeAccounts(rows: AccountRow[]): Promise<void>;
  /** The token makes a retried insert a no-op, because cases is an append-only table. */
  writeCases(rows: CaseRow[], dedupToken: string): Promise<void>;
  markImported(name: string, checksum: string, rows: number): Promise<void>;
}

/**
 * Inserts seed accounts and cases once. The marker is written last, so a crash halfway
 * re-runs. Accounts are versioned (replaced under FINAL) and cases carry a deduplication
 * token, so the repeat never duplicates. Routing the seeded cases happens in #31.
 */
export async function seedOnce(
  store: SeedStore,
  data: SeedData,
  now: DateTime,
  log: (message: string) => void = () => undefined,
): Promise<boolean> {
  if (await store.isImported(SEED_IMPORT)) {
    log('Seed data already loaded');
    return false;
  }
  const rows = toRows(data, now);
  await store.writeAccounts(rows.accounts);
  await store.writeCases(rows.cases, `${SEED_IMPORT}:cases`);
  await store.markImported(SEED_IMPORT, SEED_IMPORT, rows.accounts.length + rows.cases.length);
  log(`Seeded ${String(rows.accounts.length)} accounts and ${String(rows.cases.length)} cases`);
  return true;
}
