import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (file: string) => fileURLToPath(new URL(`../../../../${file}`, import.meta.url));

/** Loads .env.example, then .env if present, the same order Docker Compose uses. */
export function loadTestEnv(): void {
  const local = root('.env');
  if (existsSync(local)) process.loadEnvFile(local);
  // loadEnvFile does not overwrite variables that are already set, so .env wins.
  process.loadEnvFile(root('.env.example'));
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing ${name} for integration tests (see .env.example)`);
  }
  return value;
}
