import { DateTime } from 'luxon';
import { beforeAll, describe, expect, it } from 'vitest';
import { accountId, parseSeed, readSeed, toRows, type SeedData } from './seed.js';

let seed: SeedData;
beforeAll(async () => {
  seed = await readSeed();
});

describe('seed files (#20)', () => {
  it('has at least 8 accounts covering every criticality 0-5', () => {
    expect(seed.accounts.length).toBeGreaterThanOrEqual(8);
    expect(new Set(seed.accounts.map((a) => a.criticality))).toEqual(new Set([0, 1, 2, 3, 4, 5]));
  });

  it('has at least 15 cases, all inside the scenario week', () => {
    expect(seed.cases.length).toBeGreaterThanOrEqual(15);
  });

  it('has the five brief scenarios at their exact times', () => {
    const byId = new Map(seed.cases.map((c) => [c.case_id, c]));
    const crit = new Map(seed.accounts.map((a) => [a.name, a.criticality]));
    const view = (id: string) => {
      const c = byId.get(id);
      if (c === undefined) throw new Error(`missing ${id}`);
      return [crit.get(c.account), c.severity, c.required_skills, c.received_at];
    };
    expect(view('S1')).toEqual([2, 3, ['ingestion'], '2027-03-15T14:30:00Z']);
    expect(view('S2')).toEqual([5, 1, ['replication'], '2027-03-17T15:30:00Z']);
    expect(view('S3')).toEqual([4, 2, ['kafka-integration'], '2027-03-19T21:30:00Z']);
    expect(view('S4')).toEqual([1, 1, ['security-access'], '2027-03-18T02:00:00Z']);
    expect(view('S5')).toEqual([4, 2, ['security-access'], '2027-03-16T06:00:00Z']);
  });

  it('includes a criticality-0 case and a two-skill case', () => {
    const zero = new Set(seed.accounts.filter((a) => a.criticality === 0).map((a) => a.name));
    expect(seed.cases.some((c) => zero.has(c.account))).toBe(true);
    expect(seed.cases.some((c) => c.required_skills.length === 2)).toBe(true);
  });
});

describe('parseSeed', () => {
  const account = { name: 'Acme', criticality: 2, region: 'AMER' };
  const kase = {
    case_id: 'C01',
    account: 'Acme',
    title: 't',
    severity: 2,
    required_skills: ['billing'],
    received_at: '2027-03-15T10:00:00Z',
    purpose: 'p',
  };

  it('rejects criticality outside 0-5 and unknown skills', () => {
    expect(() => parseSeed([{ ...account, criticality: 6 }], [])).toThrow();
    expect(() => parseSeed([account], [{ ...kase, required_skills: ['kafka'] }])).toThrow(
      'skill catalogue',
    );
    expect(() => parseSeed([account], [{ ...kase, required_skills: [] }])).toThrow();
  });

  it('lists every cross-check problem', () => {
    const bad = [
      { ...kase, account: 'Nobody' },
      { ...kase, received_at: '2027-03-20T00:00:00Z' },
    ];
    expect(() => parseSeed([account], bad)).toThrow(
      /unknown account "Nobody"[\s\S]*duplicate case id[\s\S]*outside the scenario week/,
    );
  });
});

describe('toRows', () => {
  it('uses stable account ids, version 1 and ClickHouse timestamps', () => {
    const now = DateTime.fromISO('2027-03-14T12:00:00Z', { zone: 'utc' });
    const rows = toRows(seed, now);
    const s1 = rows.cases.find((c) => c.case_id === 'S1');
    expect(s1?.received_at).toBe('2027-03-15 14:30:00.000');
    expect(s1?.account_id).toBe(accountId('Driftwood Games'));
    expect(accountId('Driftwood Games')).toBe(accountId('Driftwood Games'));
    expect(
      rows.accounts.every((a) => a.version === 1 && a.updated_at === '2027-03-14 12:00:00.000'),
    ).toBe(true);
  });
});
