import { describe, expect, it } from 'vitest';
import { exclusionReasons } from './eligibility.js';
import { agent, CONFIG, hours, kase, MON_FRI, utc } from './test/fixtures.js';

// Berlin is UTC+1 in the scenario week, so 15:00 Berlin = 14:00Z.
const berlinL1 = agent({
  id: 'berlin-l1',
  region: 'EMEA',
  timeZone: 'Europe/Berlin',
  weeklyHours: hours(MON_FRI, '08:00', '16:00'),
});
const sev = (severity: 1 | 2 | 3, iso: string) => kase({ severity, receivedAt: utc(iso) });

describe('EMEA L1 Sev-2 cut-off from 15:00 local, inclusive (#46, DL-14)', () => {
  it('allows a Sev-2 just before 15:00', () => {
    expect(
      exclusionReasons(berlinL1, sev(2, '2027-03-16T13:59:59.999Z'), 'L1', [], CONFIG),
    ).toEqual([]);
  });

  it('excludes a Sev-2 at exactly 15:00 with EMEA_L1_SEV2_AFTER_15', () => {
    expect(exclusionReasons(berlinL1, sev(2, '2027-03-16T14:00:00Z'), 'L1', [], CONFIG)).toEqual([
      'EMEA_L1_SEV2_AFTER_15',
    ]);
  });

  it('only applies to Sev-2', () => {
    expect(exclusionReasons(berlinL1, sev(1, '2027-03-16T14:30:00Z'), 'L1', [], CONFIG)).toEqual(
      [],
    );
    expect(exclusionReasons(berlinL1, sev(3, '2027-03-16T14:30:00Z'), 'L1', [], CONFIG)).toEqual(
      [],
    );
  });

  it('only applies to EMEA L1s', () => {
    const berlinL2 = { ...berlinL1, id: 'berlin-l2', level: 'L2' as const };
    expect(exclusionReasons(berlinL2, sev(2, '2027-03-16T14:30:00Z'), 'L2', [], CONFIG)).toEqual(
      [],
    );
    const amerL1 = agent({ id: 'ny-l1' }); // 15:30 in New York = 19:30Z
    expect(exclusionReasons(amerL1, sev(2, '2027-03-16T19:30:00Z'), 'L1', [], CONFIG)).toEqual([]);
  });

  it("uses the agent's own zone", () => {
    const londonL1 = agent({ id: 'london-l1', region: 'EMEA', timeZone: 'Europe/London' });
    expect(exclusionReasons(londonL1, sev(2, '2027-03-16T14:59:00Z'), 'L1', [], CONFIG)).toEqual(
      [],
    );
    expect(exclusionReasons(londonL1, sev(2, '2027-03-16T15:00:00Z'), 'L1', [], CONFIG)).toEqual([
      'EMEA_L1_SEV2_AFTER_15',
    ]);
  });

  it('is off when the config turns it off', () => {
    const off = { ...CONFIG, emeaL1Sev2CutoffMinute: null };
    expect(exclusionReasons(berlinL1, sev(2, '2027-03-16T14:30:00Z'), 'L1', [], off)).toEqual([]);
  });
});
