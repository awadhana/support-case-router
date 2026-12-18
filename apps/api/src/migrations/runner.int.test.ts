import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../test/clickhouse.js';
import { loadMigrations } from './files.js';
import { migrate } from './runner.js';
import { schemaMigrationsRepo } from '../repos/schema-migrations.js';

let db: TestDatabase;
let dir: string;

beforeAll(async () => {
  db = await createTestDatabase();
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await writeFile(
    join(dir, '0001_first.sql'),
    'CREATE TABLE IF NOT EXISTS first (x UInt8) ENGINE = MergeTree ORDER BY x\n',
  );
  await writeFile(
    join(dir, '0002_second.sql'),
    'CREATE TABLE IF NOT EXISTS second (y UInt8) ENGINE = MergeTree ORDER BY y\r\n',
  );
});

afterAll(async () => {
  await db.drop();
  await rm(dir, { recursive: true, force: true });
});

describe('migration runner against ClickHouse', () => {
  it('applies files, records them in schema_migrations, and is safe to run twice', async () => {
    const repo = schemaMigrationsRepo(db.client);
    const first = await migrate(repo, await loadMigrations(dir));
    const second = await migrate(repo, await loadMigrations(dir));
    expect(first.map((m) => m.version)).toEqual([1, 2]);
    expect(second).toEqual([]);

    const rows = await (
      await db.client.query({
        query: 'SELECT version, name FROM schema_migrations ORDER BY version',
        format: 'JSONEachRow',
      })
    ).json<{ version: number; name: string }>();
    expect(rows).toEqual([
      { version: 1, name: 'first' },
      { version: 2, name: 'second' },
    ]);
  });

  it('refuses to start when an applied file was edited', async () => {
    await writeFile(
      join(dir, '0001_first.sql'),
      'CREATE TABLE IF NOT EXISTS first (x UInt16) ENGINE = MergeTree ORDER BY x\n',
    );
    await expect(
      migrate(schemaMigrationsRepo(db.client), await loadMigrations(dir)),
    ).rejects.toThrow(/changed after it was applied/);
  });

  it('rejects a file with more than one statement', async () => {
    await writeFile(join(dir, '0003_two_statements.sql'), 'SELECT 1;\nSELECT 2;\n');
    await writeFile(
      join(dir, '0001_first.sql'),
      'CREATE TABLE IF NOT EXISTS first (x UInt8) ENGINE = MergeTree ORDER BY x\n',
    );
    await expect(
      migrate(schemaMigrationsRepo(db.client), await loadMigrations(dir)),
    ).rejects.toThrow(/Multi-statements are not allowed/);
  });
});
