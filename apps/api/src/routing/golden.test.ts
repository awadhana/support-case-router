import {
  route,
  type Agent,
  type AgentLoad,
  type Decision,
  type ExclusionReason,
  type Notification,
  type RoutingConfig,
  type TimeOff,
} from '@scr/routing';
import { DateTime } from 'luxon';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRawFiles } from '../import/files.js';
import { importRaw, type AgentRow, type TimeOffRow } from '../import/normalize.js';
import { readSeed } from '../seed/seed.js';

// Golden tests (#27): the real raw export through the importer, then every seed case routed
// in received order. Each assignment feeds the next case's 7-day load, as in production.

const CONFIG: RoutingConfig = { hash: 'golden', emeaL1Sev2CutoffMinute: 15 * 60 };
const utc = (sql: string) => DateTime.fromSQL(sql, { zone: 'utc' });

const toAgent = (row: AgentRow): Agent => ({
  id: row.agent_id,
  name: row.name,
  email: row.email,
  level: row.level,
  region: row.region,
  timeZone: row.time_zone,
  severities: row.severities,
  skills: row.skills,
  weeklyHours: row.weekly_hours.map((h) => ({
    weekday: h.weekday,
    startMinute: h.start_minute,
    endMinute: h.end_minute,
  })),
});
const toTimeOff = (row: TimeOffRow): TimeOff => ({
  agentId: row.agent_id,
  startsAt: utc(row.starts_at),
  endsAt: utc(row.ends_at),
});

/** The load query of #31, in memory: assignments in [now - 7 days, now) and the latest one. */
function loadsAt(history: { agentId: string; at: DateTime }[], now: DateTime): AgentLoad[] {
  const byAgent = new Map<string, DateTime[]>();
  for (const h of history.filter((x) => x.at < now)) {
    byAgent.set(h.agentId, [...(byAgent.get(h.agentId) ?? []), h.at]);
  }
  const since = now.minus({ days: 7 });
  return [...byAgent].map(([agentId, times]) => ({
    agentId,
    assignments7d: times.filter((t) => t >= since).length,
    lastAssignedAt: DateTime.max(...times) ?? null,
  }));
}

const decisions = new Map<string, Decision>();
let names = new Map<string, string>();
let setupError: Error | null = null;

/** Routes every seed case in received order. Any error is kept, so each test fails on it. */
async function routeSeedWeek(): Promise<void> {
  const imported = importRaw(await readRawFiles(), DateTime.utc());
  const agents = imported.agents.map(toAgent);
  const timeOff = imported.timeOff.map(toTimeOff);
  names = new Map(agents.map((a) => [a.id, a.name]));
  const seed = await readSeed();
  const criticality = new Map(seed.accounts.map((a) => [a.name, a.criticality]));
  const history: { agentId: string; at: DateTime }[] = [];
  const cases = [...seed.cases].sort((a, b) => a.received_at.localeCompare(b.received_at));
  for (const c of cases) {
    const receivedAt = DateTime.fromISO(c.received_at, { zone: 'utc' });
    const decision = route({
      case: {
        caseId: c.case_id,
        criticality: criticality.get(c.account) ?? -1,
        severity: c.severity as 1 | 2 | 3,
        requiredSkills: c.required_skills,
        receivedAt,
      },
      agents,
      timeOff,
      loads: loadsAt(history, receivedAt),
      config: CONFIG,
      now: receivedAt,
    });
    decisions.set(c.case_id, decision);
    if (decision.winnerAgentId !== null) {
      history.push({ agentId: decision.winnerAgentId, at: receivedAt });
    }
  }
}

// A failing beforeAll would skip every test and hide the broken setup, so the error is
// kept here and rethrown by each test instead.
beforeAll(async () => {
  try {
    await routeSeedWeek();
  } catch (error) {
    setupError = error instanceof Error ? error : new Error(String(error));
  }
});

function decision(id: string): Decision {
  if (setupError !== null) throw setupError;
  const d = decisions.get(id);
  if (d === undefined) throw new Error(`${id} was not routed`);
  return d;
}

const owner = (id: string) => {
  const d = decision(id);
  return d.winnerAgentId === null ? 'ESCALATED' : names.get(d.winnerAgentId);
};
const reasons = (id: string, name: string, stage = 'PRIMARY'): ExclusionReason[] | undefined =>
  decision(id).candidates.find((c) => c.agentName === name && c.stage === stage)?.exclusionReasons;
/** Eligible candidates, best first. */
const eligibleByRank = (id: string) =>
  decision(id)
    .candidates.filter((c) => c.eligible)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
const webhook = (name: string): Notification[] => [
  {
    channel: 'AGENT_WEBHOOK',
    agentId: [...names].find(([, n]) => n === name)?.[0] ?? null,
    urgent: false,
  },
];
const escalation = (urgent: boolean): Notification[] => [
  { channel: 'ESCALATION_CHANNEL', agentId: null, urgent },
];

describe('brief scenarios S1-S5 (#27)', () => {
  it("S1 goes to Liam O'Connor, the best ingestion skill among L1s on shift", () => {
    expect(owner('S1')).toBe("Liam O'Connor");
    expect(decision('S1').notifications).toEqual([]);
    expect(reasons('S1', 'Ada Park')).toContain('ON_TIME_OFF');
    expect(reasons('S1', 'Tunde Bakare')).toContain('SEVERITY_NOT_ALLOWED');
    // Ben is on shift at 08:30 in Denver (UTC-6 after the US DST change), ranked second.
    const ben = decision('S1').candidates.find((c) => c.agentName === 'Ben Osei');
    expect([ben?.localTime, ben?.eligible, ben?.rank]).toEqual([
      'Mon 2027-03-15 08:30 America/Denver',
      true,
      2,
    ]);
  });

  it('S2 goes to Carla Mendes and notifies her, with Omar at the dentist', () => {
    expect(owner('S2')).toBe('Carla Mendes');
    expect(decision('S2').notifications).toEqual(webhook('Carla Mendes'));
    expect(reasons('S2', 'Omar Haddad')).toEqual(['ON_TIME_OFF']);
    expect(reasons('S2', 'Arjun Nair')).toEqual(['NOT_WORKING', 'SEVERITY_NOT_ALLOWED']);
  });

  it('S3 is ESCALATED and urgent: no L2 on shift Friday night, no L3 either', () => {
    expect(owner('S3')).toBe('ESCALATED');
    expect(decision('S3').stage).toBe('NONE');
    expect(decision('S3').notifications).toEqual(escalation(true));
    expect(reasons('S3', 'Carla Mendes')).toEqual(['NOT_WORKING']);
    expect(reasons('S3', 'Dev Raman', 'L3_FALLBACK')).toEqual(['ON_TIME_OFF']);
    expect(reasons('S3', 'Mei Tanaka', 'L3_FALLBACK')).toEqual(['NOT_WORKING']);
  });

  it('S4 is ESCALATED, not urgent: no L1 takes Sev-1 at that hour, both L3s away', () => {
    expect(owner('S4')).toBe('ESCALATED');
    expect(decision('S4').notifications).toEqual(escalation(false));
    expect(reasons('S4', 'Sofia Lindqvist')).toEqual(['NOT_WORKING']);
    expect(reasons('S4', "Liam O'Connor")).toEqual(['NOT_WORKING', 'SEVERITY_NOT_ALLOWED']);
    expect(reasons('S4', 'Mei Tanaka', 'L3_FALLBACK')).toEqual(['ON_TIME_OFF']);
  });

  it('S5 goes to Arjun Nair and notifies him, the only L2 on shift', () => {
    expect(owner('S5')).toBe('Arjun Nair');
    expect(decision('S5').notifications).toEqual(webhook('Arjun Nair'));
    expect(reasons('S5', 'Carla Mendes')).toEqual(['NOT_WORKING']);
    expect(reasons('S5', 'Omar Haddad')).toEqual(['NOT_WORKING']);
  });
});

describe('seed cases, routed in received order (#27)', () => {
  it("C01 goes to Liam on Friday's overnight shift (Saturday 01:00 in Sydney)", () => {
    expect(owner('C01')).toBe("Liam O'Connor");
  });

  it('C02 goes to Sofia just before the EMEA cut-off (14:55 Berlin)', () => {
    expect(owner('C02')).toBe('Sofia Lindqvist');
    expect(decision('C02').notifications).toEqual(webhook('Sofia Lindqvist'));
  });

  it('C03 goes to Liam because Sofia is past the cut-off (15:05 Berlin)', () => {
    expect(owner('C03')).toBe("Liam O'Connor");
    expect(reasons('C03', 'Sofia Lindqvist')).toEqual(['EMEA_L1_SEV2_AFTER_15']);
    const liam = decision('C03').candidates.find((c) => c.won);
    expect(liam?.skill.noSkillMatch).toBe(true);
  });

  it('C04 is a zero-skill tie with equal load, so the least recently assigned wins: Carla', () => {
    expect(owner('C04')).toBe('Carla Mendes');
    const ranked = eligibleByRank('C04');
    expect(ranked.map((c) => [c.agentName, c.skill.total, c.assignments7d])).toEqual([
      ['Carla Mendes', 0, 1],
      ['Omar Haddad', 0, 1],
    ]);
  });

  it('C05 goes to Arjun on a two-skill partial match, 50% against Omar at 30%', () => {
    expect(owner('C05')).toBe('Arjun Nair');
    const scores = eligibleByRank('C05').map((c) => [c.agentName, c.skill.score]);
    expect(scores).toEqual([
      ['Arjun Nair', 0.5],
      ['Omar Haddad', 0.3],
    ]);
  });

  it('C06 (criticality 0, not specified) routes like 1-3 and goes to Liam', () => {
    expect(decision('C06').criticality).toBe(0);
    expect(decision('C06').targetLevel).toBe('L1');
    expect(owner('C06')).toBe("Liam O'Connor");
  });

  it('C07 is an exact tie with no load on either side, so email A-Z wins: Carla', () => {
    expect(owner('C07')).toBe('Carla Mendes');
  });

  it("C08 is the same tie, but Carla now has C07, so Omar's lower load wins", () => {
    expect(owner('C08')).toBe('Omar Haddad');
  });

  it('C09 falls back to Mei Tanaka (L3) with no L2 on shift', () => {
    expect(owner('C09')).toBe('Mei Tanaka');
    expect(decision('C09').stage).toBe('L3_FALLBACK');
    expect(decision('C09').notifications).toEqual(webhook('Mei Tanaka'));
  });

  it('C10 goes to Arjun with no skill match, because Omar is at the dentist', () => {
    expect(owner('C10')).toBe('Arjun Nair');
    expect(reasons('C10', 'Omar Haddad')).toEqual(['ON_TIME_OFF']);
  });
});
