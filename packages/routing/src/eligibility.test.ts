import { describe, expect, it } from 'vitest';
import { exclusionReasons, targetLevel } from './eligibility.js';
import { agent, CONFIG, kase, utc } from './test/fixtures.js';

describe('targetLevel (#22, DL-01, DL-02)', () => {
  it('sends criticality 0-3 to L1, including 0 (not specified)', () => {
    expect([0, 1, 2, 3].map(targetLevel)).toEqual(['L1', 'L1', 'L1', 'L1']);
  });

  it('sends criticality 4-5 to L2', () => {
    expect([4, 5].map(targetLevel)).toEqual(['L2', 'L2']);
  });
});

describe('exclusionReasons (#22, DL-16)', () => {
  // Mon 2027-03-15 15:00Z = 11:00 in New York, inside the default 09:00-17:00 block.
  const atWork = kase({ severity: 2, receivedAt: utc('2027-03-15T15:00:00Z') });

  it('returns nothing for an eligible agent', () => {
    expect(exclusionReasons(agent({ id: 'ok' }), atWork, 'L1', [], CONFIG)).toEqual([]);
  });

  it('excludes an agent at another level with WRONG_LEVEL', () => {
    expect(exclusionReasons(agent({ id: 'l2', level: 'L2' }), atWork, 'L1', [], CONFIG)).toEqual([
      'WRONG_LEVEL',
    ]);
  });

  it('excludes an agent outside their hours with NOT_WORKING', () => {
    const late = kase({ severity: 2, receivedAt: utc('2027-03-15T22:00:00Z') }); // 18:00 local
    expect(exclusionReasons(agent({ id: 'late' }), late, 'L1', [], CONFIG)).toEqual([
      'NOT_WORKING',
    ]);
  });

  it('excludes an agent on time off with ON_TIME_OFF', () => {
    const off = [
      {
        agentId: 'off',
        startsAt: utc('2027-03-15T00:00:00Z'),
        endsAt: utc('2027-03-16T00:00:00Z'),
      },
    ];
    expect(exclusionReasons(agent({ id: 'off' }), atWork, 'L1', off, CONFIG)).toEqual([
      'ON_TIME_OFF',
    ]);
  });

  it('excludes an agent who does not take the severity with SEVERITY_NOT_ALLOWED', () => {
    const sev3only = agent({ id: 'sev3', severities: [3] });
    expect(exclusionReasons(sev3only, atWork, 'L1', [], CONFIG)).toEqual(['SEVERITY_NOT_ALLOWED']);
  });

  it('never makes an agent with no severities eligible (D6)', () => {
    const none = agent({ id: 'none', severities: [] });
    for (const severity of [1, 2, 3] as const) {
      expect(exclusionReasons(none, kase({ severity }), 'L1', [], CONFIG)).toEqual([
        'SEVERITY_NOT_ALLOWED',
      ]);
    }
  });

  it('lists every code that applies, in a fixed order', () => {
    const everything = agent({ id: 'x', level: 'L2', severities: [3] });
    const off = [
      { agentId: 'x', startsAt: utc('2027-03-15T00:00:00Z'), endsAt: utc('2027-03-16T00:00:00Z') },
    ];
    const late = kase({ severity: 2, receivedAt: utc('2027-03-15T22:00:00Z') });
    expect(exclusionReasons(everything, late, 'L1', off, CONFIG)).toEqual([
      'WRONG_LEVEL',
      'NOT_WORKING',
      'ON_TIME_OFF',
      'SEVERITY_NOT_ALLOWED',
    ]);
  });
});
