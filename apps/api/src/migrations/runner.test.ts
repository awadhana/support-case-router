import { describe, expect, it } from 'vitest';
import { toMigration } from './files.js';
import { migrate, type AppliedMigration, type MigrationStore } from './runner.js';

function fakeStore(initial: AppliedMigration[] = []) {
  const applied = [...initial];
  const executed: string[] = [];
  const store: MigrationStore = {
    ensureTable: () => Promise.resolve(),
    applied: () => Promise.resolve([...applied]),
    execute: (sql) => {
      executed.push(sql);
      return Promise.resolve();
    },
    record: (m) => {
      applied.push(m);
      return Promise.resolve();
    },
  };
  return { store, applied, executed };
}

const m1 = toMigration('0001_one.sql', 'CREATE TABLE one (x UInt8) ENGINE = Memory');
const m2 = toMigration('0002_two.sql', 'CREATE TABLE two (x UInt8) ENGINE = Memory');

describe('migrate', () => {
  it('applies pending migrations in version order and records each', async () => {
    const { store, applied, executed } = fakeStore();
    await migrate(store, [m2, m1]);
    expect(executed).toEqual([m1.sql, m2.sql]);
    expect(applied.map((a) => a.version)).toEqual([1, 2]);
  });

  it('is safe to run twice', async () => {
    const { store, executed } = fakeStore();
    await migrate(store, [m1, m2]);
    const second = await migrate(store, [m1, m2]);
    expect(second).toEqual([]);
    expect(executed).toHaveLength(2);
  });

  it('only applies migrations that are new', async () => {
    const { store, executed } = fakeStore([{ version: 1, name: 'one', checksum: m1.checksum }]);
    await migrate(store, [m1, m2]);
    expect(executed).toEqual([m2.sql]);
  });

  it('stops before running anything when an applied migration was edited', async () => {
    const { store, executed } = fakeStore([{ version: 1, name: 'one', checksum: 'old' }]);
    await expect(migrate(store, [m1, m2])).rejects.toThrow(/0001_one|1_one changed/);
    expect(executed).toEqual([]);
  });
});
