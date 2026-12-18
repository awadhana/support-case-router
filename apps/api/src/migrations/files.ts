import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface MigrationFile {
  version: number;
  name: string;
  sql: string;
  checksum: string;
}

/** apps/api/migrations, from both src/ (tests) and dist/ (container). */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

const FILE_NAME = /^(\d{4})_([a-z0-9_]+)\.sql$/;

/**
 * Normalises line endings before hashing and running, so a Windows checkout (CRLF)
 * and the container (LF) produce the same checksum for the same file.
 */
export function toMigration(fileName: string, raw: string): MigrationFile {
  const match = FILE_NAME.exec(fileName);
  if (!match?.[1] || !match[2]) {
    throw new Error(`Bad migration file name "${fileName}": expected NNNN_name.sql`);
  }
  const sql = raw.replace(/\r\n?/g, '\n').trim();
  if (sql === '') throw new Error(`Migration ${fileName} is empty`);
  return {
    version: Number(match[1]),
    name: match[2],
    sql,
    checksum: createHash('sha256').update(sql).digest('hex'),
  };
}

/** Reads every NNNN_name.sql file in dir, in version order. One statement per file. */
export async function loadMigrations(dir: string = MIGRATIONS_DIR): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  const files = await Promise.all(
    names.map(async (n) => toMigration(n, await readFile(join(dir, n), 'utf8'))),
  );
  const seen = new Set<number>();
  for (const f of files) {
    if (seen.has(f.version)) throw new Error(`Duplicate migration version ${String(f.version)}`);
    seen.add(f.version);
  }
  return files;
}
