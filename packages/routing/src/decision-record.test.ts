import { describe, expect, it } from 'vitest';
import { agent, utc } from './test/fixtures.js';
import { allDay, AT, l1, l2, l3, run, winnerName } from './test/route-fixtures.js';
import type { AgentLoad } from './types.js';

describe('route: decision record (#26)', () => {
  it('lists every agent once at PRIMARY, and the L3s again on fallback (DL-17)', () => {
    const d = run([l1, l2, l3], {}, [allDay('l1')]);
    expect(d.candidates.map((c) => [c.stage, c.agentId])).toEqual([
      ['PRIMARY', 'l1'],
      ['PRIMARY', 'l2'],
      ['PRIMARY', 'l3'],
      ['L3_FALLBACK', 'l3'],
    ]);
  });

  it('gives every excluded candidate a reason and no rank, and ranks the eligible ones', () => {
    const second = agent({ id: 'l1b', level: 'L1', skills: { ingestion: 1 } });
    const d = run([l1, second, l2]);
    const view = d.candidates.map((c) => [
      c.agentId,
      c.eligible,
      c.exclusionReasons,
      c.rank,
      c.won,
    ]);
    expect(view).toEqual([
      ['l1', true, [], 1, true],
      ['l1b', true, [], 2, false],
      ['l2', false, ['WRONG_LEVEL'], null, false],
    ]);
  });

  it('copies the tie-break inputs, skills and local time into each candidate', () => {
    const load: AgentLoad = {
      agentId: 'l1',
      assignments7d: 2,
      lastAssignedAt: utc('2027-03-14T10:00:00Z'),
    };
    const c = run([l1], {}, [], [load]).candidates[0];
    expect(c?.assignments7d).toBe(2);
    expect(c?.lastAssignedAt?.toISO()).toBe('2027-03-14T10:00:00.000Z');
    expect(c?.skill).toMatchObject({ breakdown: { ingestion: 3 }, total: 3, score: 0.6 });
    expect(c?.localTime).toBe('Mon 2027-03-15 11:00 America/New_York');
  });

  it('treats an agent with no load row as never assigned', () => {
    const c = run([l1]).candidates[0];
    expect([c?.assignments7d, c?.lastAssignedAt]).toEqual([0, null]);
  });

  it('records business time, criticality as given, and the config hash (DL-12, DL-13)', () => {
    const d = run([l1], { criticality: 0, severity: 2, caseId: 'C06' });
    expect(d.decidedAt.toISO()).toBe(AT.toISO());
    expect([d.caseId, d.criticality, d.severity, d.configHash]).toEqual([
      'C06',
      0,
      2,
      'test-config-hash',
    ]);
  });

  it('is pure: the same input gives the same decision', () => {
    expect(run([l1, l2, l3])).toEqual(run([l1, l2, l3]));
  });

  it('writes a short summary naming the winner', () => {
    const d = run([l1]);
    expect(d.summary).toContain('Lee One');
    expect(
      d.summary.split(/[.!?](\s|$)/).filter((s) => s.trim().length > 1).length,
    ).toBeLessThanOrEqual(2);
    expect(winnerName(d)).toBe('Lee One');
  });

  it('says the case was escalated when nobody is eligible', () => {
    expect(run([]).summary.toLowerCase()).toContain('escalated');
  });
});

describe('route: notifications (#26, DL-09)', () => {
  it('notifies the agent for a Sev-1 or Sev-2 assignment', () => {
    for (const severity of [1, 2] as const) {
      expect(run([l1], { severity }).notifications).toEqual([
        { channel: 'AGENT_WEBHOOK', agentId: 'l1', urgent: false },
      ]);
    }
  });

  it('sends nothing for a Sev-3 assignment', () => {
    expect(run([l1], { severity: 3 }).notifications).toEqual([]);
  });

  it('posts every escalation to the escalation channel, urgent for criticality 4-5', () => {
    const urgency = [0, 1, 2, 3, 4, 5].map(
      (criticality) => run([], { criticality }).notifications[0]?.urgent,
    );
    expect(urgency).toEqual([false, false, false, false, true, true]);
    expect(run([], { criticality: 5 }).notifications).toEqual([
      { channel: 'ESCALATION_CHANNEL', agentId: null, urgent: true },
    ]);
  });
});
