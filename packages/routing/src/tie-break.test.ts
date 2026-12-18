import { describe, expect, it } from 'vitest';
import { rank, type Rankable } from './tie-break.js';
import { utc } from './test/fixtures.js';

const c = (email: string, overrides: Partial<Rankable> = {}): Rankable => ({
  agentId: email,
  email,
  skillTotal: 3,
  assignments7d: 0,
  lastAssignedAt: null,
  ...overrides,
});
const order = (items: Rankable[]) => rank(items).map((x) => x.email);

describe('rank: skill total, then DL-07 tie-break (#24)', () => {
  it('puts the higher skill total first', () => {
    expect(order([c('a', { skillTotal: 3 }), c('b', { skillTotal: 4 })])).toEqual(['b', 'a']);
  });

  it('ranks a zero skill match last, whatever its load (DL-06)', () => {
    expect(
      order([c('zero', { skillTotal: 0 }), c('busy', { skillTotal: 1, assignments7d: 9 })]),
    ).toEqual(['busy', 'zero']);
  });

  it('on equal totals, prefers fewer assignments in the last 7 days', () => {
    expect(order([c('a', { assignments7d: 2 }), c('b', { assignments7d: 1 })])).toEqual(['b', 'a']);
  });

  it('then prefers the least recently assigned, with never assigned first', () => {
    const earlier = c('b', { assignments7d: 1, lastAssignedAt: utc('2027-03-15T15:30:00Z') });
    const later = c('a', { assignments7d: 1, lastAssignedAt: utc('2027-03-15T15:45:00Z') });
    expect(order([later, earlier])).toEqual(['b', 'a']);
    const never = c('z', { assignments7d: 1 });
    expect(order([earlier, never])).toEqual(['z', 'b']);
  });

  it('then sorts by email A-Z', () => {
    expect(order([c('omar@example.com'), c('carla@example.com')])).toEqual([
      'carla@example.com',
      'omar@example.com',
    ]);
  });

  it('compares whole-number totals, so equal means equal (DL-19)', () => {
    // 4 of 15 and 4 of 15: an exact tie, settled by load, not by float noise.
    expect(order([c('a', { skillTotal: 4, assignments7d: 1 }), c('b', { skillTotal: 4 })])).toEqual(
      ['b', 'a'],
    );
  });

  it('does not change the input', () => {
    const input = [c('b'), c('a')];
    rank(input);
    expect(input.map((x) => x.email)).toEqual(['b', 'a']);
  });
});
