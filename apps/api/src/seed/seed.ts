import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { SKILLS } from '../import/catalogue.js';
import { uuidV5 } from '../import/uuid.js';

/** seed/ at the repo root, from both src/ (tests) and dist/ (container). */
export const SEED_DIR = fileURLToPath(new URL('../../../../seed/', import.meta.url));

/** The scenario week from the brief: Monday 2027-03-15 to Friday 2027-03-19 (UTC bounds). */
export const WEEK_START = DateTime.fromISO('2027-03-15T00:00:00Z', { zone: 'utc' });
export const WEEK_END = DateTime.fromISO('2027-03-20T00:00:00Z', { zone: 'utc' });

const accountSchema = z.object({
  name: z.string().min(1),
  criticality: z.int().min(0).max(5),
  region: z.enum(['AMER', 'EMEA', 'APAC']),
});

const caseSchema = z.object({
  case_id: z.string().regex(/^(S\d|C\d{2})$/),
  account: z.string().min(1),
  title: z.string().min(1),
  severity: z.int().min(1).max(3),
  required_skills: z
    .array(z.string().refine((s) => SKILLS.has(s), { error: 'is not in the skill catalogue' }))
    .min(1),
  received_at: z.iso.datetime(),
  purpose: z.string().min(1),
});

export type SeedAccount = z.infer<typeof accountSchema>;
export type SeedCase = z.infer<typeof caseSchema>;

export interface SeedData {
  accounts: SeedAccount[];
  cases: SeedCase[];
}

export interface AccountRow {
  account_id: string;
  name: string;
  criticality: number;
  region: string;
  updated_at: string;
  version: number;
  is_deleted: number;
}

export interface CaseRow {
  case_id: string;
  account_id: string;
  title: string;
  severity: number;
  required_skills: string[];
  received_at: string;
  created_at: string;
}

const CH_FORMAT = 'yyyy-MM-dd HH:mm:ss.SSS';
export const accountId = (name: string) => uuidV5(`account:${name}`);

/** Parses and cross-checks the seed files. Throws with every problem found. */
export function parseSeed(accountsJson: unknown, casesJson: unknown): SeedData {
  const accounts = z.array(accountSchema).parse(accountsJson);
  const cases = z.array(caseSchema).parse(casesJson);
  const problems: string[] = [];
  const names = new Set(accounts.map((a) => a.name));
  const ids = new Set<string>();
  for (const c of cases) {
    if (!names.has(c.account)) problems.push(`${c.case_id}: unknown account "${c.account}"`);
    if (ids.has(c.case_id)) problems.push(`${c.case_id}: duplicate case id`);
    ids.add(c.case_id);
    const at = DateTime.fromISO(c.received_at, { zone: 'utc' });
    if (at < WEEK_START || at >= WEEK_END) problems.push(`${c.case_id}: outside the scenario week`);
  }
  if (problems.length > 0) throw new Error(`Seed data has problems:\n- ${problems.join('\n- ')}`);
  return { accounts, cases };
}

export async function readSeed(dir: string = SEED_DIR): Promise<SeedData> {
  const read = async (file: string): Promise<unknown> =>
    JSON.parse(await readFile(join(dir, file), 'utf8')) as unknown;
  return parseSeed(await read('accounts.json'), await read('cases.json'));
}

/** Turns seed data into table rows. Pure: `now` is an input. */
export function toRows(
  data: SeedData,
  now: DateTime,
): { accounts: AccountRow[]; cases: CaseRow[] } {
  const stamp = now.toUTC().toFormat(CH_FORMAT);
  return {
    accounts: data.accounts.map((a) => ({
      account_id: accountId(a.name),
      ...a,
      updated_at: stamp,
      version: 1,
      is_deleted: 0,
    })),
    cases: data.cases.map((c) => ({
      case_id: c.case_id,
      account_id: accountId(c.account),
      title: c.title,
      severity: c.severity,
      required_skills: c.required_skills,
      received_at: DateTime.fromISO(c.received_at, { zone: 'utc' }).toFormat(CH_FORMAT),
      created_at: stamp,
    })),
  };
}
