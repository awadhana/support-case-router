import { DateTime } from 'luxon';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from './files.js';
import {
  AGENT_HEADER,
  importRaw,
  ImportError,
  parseSeverity,
  parseWorkingHours,
  type ImportResult,
  type RawFiles,
} from './normalize.js';

const now = DateTime.fromISO('2027-03-14T00:00:00Z', { zone: 'utc' });
let raw: RawFiles;
let result: ImportResult;
const agent = (name: string) => {
  const a = result.agents.find((x) => x.name === name);
  if (!a) throw new Error(`no agent ${name}`);
  return a;
};
const leave = (name: string) => result.timeOff.filter((t) => t.agent_id === agent(name).agent_id);

beforeAll(async () => {
  raw = await readRawFiles();
  result = importRaw(raw, now);
});

describe('importRaw on seed/raw', () => {
  it('imports all 10 agents and 4 time-off rows', () => {
    expect(result.agents).toHaveLength(10);
    expect(result.timeOff).toHaveLength(4);
  });

  it('D1 lower-cases emails', () => {
    expect(agent('Dev Raman').email).toBe('dev.raman@example.com');
  });

  it('D2 swaps reversed dates and flags the agent', () => {
    expect(leave('Dev Raman')[0]).toMatchObject({
      starts_at: '2027-03-15 04:00:00.000',
      ends_at: '2027-03-20 04:00:00.000',
    });
    expect(agent('Dev Raman').data_flags).toContain('TIME_OFF_DATES_SWAPPED');
  });

  it('D3 maps kafka to kafka-integration', () => {
    expect(agent('Carla Mendes').skills).toEqual({ replication: 4, 'kafka-integration': 3 });
  });

  it('D4 clamps proficiency 6 to 5 and flags it', () => {
    expect(agent('Arjun Nair').skills['security-access']).toBe(5);
    expect(agent('Arjun Nair').data_flags).toContain('PROFICIENCY_CLAMPED');
  });

  it('D5 replaces CET with Europe/Berlin, flagged until confirmed', () => {
    expect(agent('Sofia Lindqvist').time_zone).toBe('Europe/Berlin');
    expect(agent('Sofia Lindqvist').data_flags).toContain('TIME_ZONE_UNCONFIRMED');
  });

  it('D6 keeps an agent with no severities, flagged', () => {
    expect(agent('Tunde Bakare').severities).toEqual([]);
    expect(agent('Tunde Bakare').data_flags).toEqual(['NO_SEVERITIES']);
  });

  it('D7 stores date-only leave as whole local days, end inclusive, in UTC', () => {
    // New York is UTC-4 after the 2027-03-14 DST change. Tokyo is UTC+9.
    expect(leave('Ada Park')[0]).toMatchObject({
      starts_at: '2027-03-15 04:00:00.000',
      ends_at: '2027-03-20 04:00:00.000',
    });
    expect(leave('Mei Tanaka')[0]).toMatchObject({
      starts_at: '2027-03-17 15:00:00.000',
      ends_at: '2027-03-19 15:00:00.000',
    });
  });

  it('D8 stores Omar local Berlin times in UTC (still winter time, UTC+1)', () => {
    expect(leave('Omar Haddad')[0]).toMatchObject({
      starts_at: '2027-03-17 11:00:00.000',
      ends_at: '2027-03-17 16:00:00.000',
      source_start: '2027-03-17T12:00',
      source_zone: 'Europe/Berlin',
    });
  });

  it('D9 keeps Liam overnight shift starting Monday to Friday', () => {
    expect(agent("Liam O'Connor").weekly_hours).toEqual(
      [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start_minute: 1320, end_minute: 360 })),
    );
  });

  it('D10 normalises severities to integers', () => {
    expect(agent('Ada Park').severities).toEqual([2, 3]);
    expect(parseSeverity('Sev-1')).toBe(1);
    expect(parseSeverity('sev3')).toBe(3);
    expect(() => parseSeverity('sev4')).toThrow();
  });

  it('only flags the agents the decision log says to flag', () => {
    const flagged = result.agents.filter((a) => a.data_flags.length > 0).map((a) => a.name);
    expect(flagged.sort()).toEqual(['Arjun Nair', 'Dev Raman', 'Sofia Lindqvist', 'Tunde Bakare']);
  });

  it('gives the same ids on every run', () => {
    const again = importRaw(raw, now.plus({ days: 1 }));
    expect(again.agents.map((a) => a.agent_id)).toEqual(result.agents.map((a) => a.agent_id));
    expect(again.timeOff.map((t) => t.time_off_id)).toEqual(
      result.timeOff.map((t) => t.time_off_id),
    );
  });
});

describe('parseWorkingHours', () => {
  it('wraps Sun-Thu across the week end', () => {
    expect(parseWorkingHours('Sun-Thu 10:00-19:00').map((h) => h.weekday)).toEqual([7, 1, 2, 3, 4]);
  });
});

describe('problems outside D1-D10 stop the import', () => {
  const header = AGENT_HEADER.join(',');
  const files = (agentRow: string, timeOff = 'Email,Start,End,Note\n'): RawFiles => ({
    agentsCsv: `${header}\n${agentRow}\n`,
    timeOffCsv: timeOff,
  });

  it('rejects an unknown skill, a non-city zone and an unknown time-off email', () => {
    const bad = files(
      'Zed,zed@example.com,EMEA,EST,L1,sev3,Mon-Fri 09:00-17:00,cooking:3',
      'Email,Start,End,Note\nnobody@example.com,2027-03-15,2027-03-16,x\n',
    );
    let error: unknown;
    try {
      importRaw(bad, now);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ImportError);
    const problems = (error as ImportError).problems.join('\n');
    expect(problems).toMatch(/time_zone must be an IANA city zone/);
    expect(problems).toMatch(/skills.cooking is not in the skill catalogue/);
    expect(problems).toMatch(/no agent with email nobody@example.com/);
  });

  it('rejects proficiency below 1 instead of fixing it', () => {
    expect(() =>
      importRaw(
        files('Zed,zed@example.com,EMEA,Europe/London,L1,sev3,Mon-Fri 09:00-17:00,billing:0'),
        now,
      ),
    ).toThrow(ImportError);
  });
});
