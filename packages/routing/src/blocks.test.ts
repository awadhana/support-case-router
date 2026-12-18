import { describe, expect, it } from 'vitest';
import { isWorkingAt } from './availability.js';
import { workingBlocks, type Interval } from './blocks.js';
import { agent, hours, MON_FRI, utc } from './test/fixtures.js';

const iso = (blocks: Interval[]) => blocks.map((b) => [b.start.toISO(), b.end.toISO()]);

describe('workingBlocks (#29)', () => {
  const ny = agent({ id: 'ny', timeZone: 'America/New_York' });
  const sydney = agent({
    id: 'sydney',
    region: 'APAC',
    timeZone: 'Australia/Sydney',
    weeklyHours: hours(MON_FRI, '22:00', '06:00'),
  });

  it('returns the local block in UTC', () => {
    expect(
      iso(workingBlocks(ny, utc('2027-03-15T00:00:00Z'), utc('2027-03-16T00:00:00Z'))),
    ).toEqual([['2027-03-15T13:00:00.000Z', '2027-03-15T21:00:00.000Z']]);
  });

  it('follows the US DST change between Friday and Monday', () => {
    expect(
      iso(workingBlocks(ny, utc('2027-03-12T00:00:00Z'), utc('2027-03-16T00:00:00Z'))),
    ).toEqual([
      ['2027-03-12T14:00:00.000Z', '2027-03-12T22:00:00.000Z'], // Fri, UTC-5
      ['2027-03-15T13:00:00.000Z', '2027-03-15T21:00:00.000Z'], // Mon, UTC-4
    ]);
  });

  it('keeps an overnight shift whole, on the day it starts', () => {
    expect(
      iso(workingBlocks(sydney, utc('2027-03-19T00:00:00Z'), utc('2027-03-21T00:00:00Z'))),
    ).toEqual([['2027-03-19T11:00:00.000Z', '2027-03-19T19:00:00.000Z']]); // Fri 22:00 to Sat 06:00
  });

  it('clips blocks to the range, including one that started before it', () => {
    expect(
      iso(workingBlocks(sydney, utc('2027-03-15T15:00:00Z'), utc('2027-03-15T16:00:00Z'))),
    ).toEqual([['2027-03-15T15:00:00.000Z', '2027-03-15T16:00:00.000Z']]);
  });

  it('agrees with isWorkingAt minute by minute across the scenario week', () => {
    const from = utc('2027-03-14T00:00:00Z');
    const to = utc('2027-03-21T00:00:00Z');
    for (const a of [ny, sydney]) {
      const blocks = workingBlocks(a, from, to);
      for (let t = from; t < to; t = t.plus({ minutes: 15 })) {
        const inBlock = blocks.some((b) => b.start <= t && t < b.end);
        expect(inBlock, `${a.id} at ${String(t.toISO())}`).toBe(isWorkingAt(a, t));
      }
    }
  });
});
