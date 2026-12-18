import type { MigrationFile } from './files.js';

export interface AppliedMigration {
  version: number;
  name: string;
  checksum: string;
}

/** Storage the runner needs. Implemented against ClickHouse in repos/schema-migrations.ts. */
export interface MigrationStore {
  ensureTable(): Promise<void>;
  applied(): Promise<AppliedMigration[]>;
  execute(sql: string): Promise<void>;
  record(migration: AppliedMigration): Promise<void>;
}

/**
 * Applies pending migrations in version order and records each one.
 * Safe to run twice: applied versions are skipped. An applied file whose content
 * changed stops the run, because schema changes belong in a new file.
 */
export async function migrate(
  store: MigrationStore,
  files: readonly MigrationFile[],
  log: (message: string) => void = () => undefined,
): Promise<MigrationFile[]> {
  await store.ensureTable();
  const applied = new Map((await store.applied()).map((a) => [a.version, a]));
  const ordered = [...files].sort((a, b) => a.version - b.version);

  for (const file of ordered) {
    const done = applied.get(file.version);
    if (done && done.checksum !== file.checksum) {
      throw new Error(
        `Migration ${String(file.version)}_${file.name} changed after it was applied. ` +
          'Add a new migration instead of editing an applied one.',
      );
    }
  }

  const pending = ordered.filter((f) => !applied.has(f.version));
  for (const file of pending) {
    log(`Applying migration ${String(file.version).padStart(4, '0')}_${file.name}`);
    await store.execute(file.sql);
    await store.record({ version: file.version, name: file.name, checksum: file.checksum });
  }
  log(
    pending.length === 0
      ? 'Schema is up to date'
      : `Applied ${String(pending.length)} migration(s)`,
  );
  return pending;
}
