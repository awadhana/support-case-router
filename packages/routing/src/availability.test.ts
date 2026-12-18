import { describe, expect, it } from 'vitest';
import { isOnTimeOff, isWorkingAt, localTimeLabel } from './availability.js';
import { agent, hours, MON_FRI, utc } from './test/fixtures.js';

describe('isWorkingAt: weekly local hours in the agent zone (#21, DL-03)', () => {
  const ny = agent({ id: 'ny', timeZone: 'America/New_York' });

  it('is working from the first minute of the block', () => {
    // Mon 2027-03-15, New York is UTC-4 after the US DST change.
    expect(isWorkingAt(ny, utc('2027-03-15T13:00:00Z'))).toBe(true); // 09:00 local
    expect(isWorkingAt(ny, utc('2027-03-15T12:59:59.999Z'))).toBe(false); // 08:59:59.999
  });

  it('is off at the end minute, because blocks are [start, end) (DL-15)', () => {
    expect(isWorkingAt(ny, utc('2027-03-15T20:59:59.999Z'))).toBe(true); // 16:59:59.999
    expect(isWorkingAt(ny, utc('2027-03-15T21:00:00Z'))).toBe(false); // 17:00
  });

  it('is off on days without a block', () => {
    expect(isWorkingAt(ny, utc('2027-03-20T14:00:00Z'))).toBe(false); // Saturday 10:00
  });

  it('follows the US DST change on 2027-03-14', () => {
    // Same UTC clock time, one hour apart in local time.
    expect(isWorkingAt(ny, utc('2027-03-12T13:30:00Z'))).toBe(false); // Fri, UTC-5: 08:30
    expect(isWorkingAt(ny, utc('2027-03-15T13:30:00Z'))).toBe(true); // Mon, UTC-4: 09:30
  });

  it('keeps Europe on winter time during the scenario week', () => {
    const berlin = agent({ id: 'berlin', region: 'EMEA', timeZone: 'Europe/Berlin' });
    expect(isWorkingAt(berlin, utc('2027-03-15T08:00:00Z'))).toBe(true); // UTC+1: 09:00
    expect(isWorkingAt(berlin, utc('2027-03-15T07:59:59.999Z'))).toBe(false);
    expect(isWorkingAt(berlin, utc('2027-03-15T15:59:59.999Z'))).toBe(true);
    expect(isWorkingAt(berlin, utc('2027-03-15T16:00:00Z'))).toBe(false); // 17:00
  });

  it('uses each block weekday, e.g. Sun-Thu in Kolkata', () => {
    const kolkata = agent({
      id: 'kolkata',
      region: 'APAC',
      timeZone: 'Asia/Kolkata',
      weeklyHours: hours([7, 1, 2, 3, 4], '10:00', '19:00'),
    });
    expect(isWorkingAt(kolkata, utc('2027-03-14T05:00:00Z'))).toBe(true); // Sun 10:30
    expect(isWorkingAt(kolkata, utc('2027-03-19T05:00:00Z'))).toBe(false); // Fri 10:30
  });
});

describe('isWorkingAt: overnight shift belongs to the day it starts (#21, D9)', () => {
  // Sydney is UTC+11 in March 2027. Mon-Fri 22:00-06:00 local = 11:00-19:00 UTC the same day.
  const sydney = agent({
    id: 'sydney',
    region: 'APAC',
    timeZone: 'Australia/Sydney',
    weeklyHours: hours(MON_FRI, '22:00', '06:00'),
  });

  it('starts at 22:00 local on a working day', () => {
    expect(isWorkingAt(sydney, utc('2027-03-15T11:00:00Z'))).toBe(true); // Mon 22:00
    expect(isWorkingAt(sydney, utc('2027-03-15T10:59:59.999Z'))).toBe(false); // Mon 21:59
  });

  it('runs past midnight into the next local day, and ends at 06:00', () => {
    expect(isWorkingAt(sydney, utc('2027-03-15T14:00:00Z'))).toBe(true); // Tue 01:00, Monday's shift
    expect(isWorkingAt(sydney, utc('2027-03-15T18:59:59.999Z'))).toBe(true); // Tue 05:59
    expect(isWorkingAt(sydney, utc('2027-03-15T19:00:00Z'))).toBe(false); // Tue 06:00
  });

  it("covers Saturday early morning from Friday's shift", () => {
    expect(isWorkingAt(sydney, utc('2027-03-19T14:00:00Z'))).toBe(true); // Sat 01:00
  });

  it('does not cover Monday early morning, because there is no Sunday shift', () => {
    expect(isWorkingAt(sydney, utc('2027-03-14T14:00:00Z'))).toBe(false); // Mon 01:00
  });
});

describe('isOnTimeOff: [start, end) in UTC (#21, DL-04)', () => {
  const rows = [
    { agentId: 'a', startsAt: utc('2027-03-17T11:00:00Z'), endsAt: utc('2027-03-17T16:00:00Z') },
    { agentId: 'b', startsAt: utc('2027-03-15T00:00:00Z'), endsAt: utc('2027-03-20T00:00:00Z') },
  ];

  it('includes the start and excludes the end', () => {
    expect(isOnTimeOff('a', rows, utc('2027-03-17T10:59:59.999Z'))).toBe(false);
    expect(isOnTimeOff('a', rows, utc('2027-03-17T11:00:00Z'))).toBe(true);
    expect(isOnTimeOff('a', rows, utc('2027-03-17T15:59:59.999Z'))).toBe(true);
    expect(isOnTimeOff('a', rows, utc('2027-03-17T16:00:00Z'))).toBe(false);
  });

  it("ignores other agents' rows", () => {
    expect(isOnTimeOff('a', rows, utc('2027-03-16T12:00:00Z'))).toBe(false);
    expect(isOnTimeOff('c', rows, utc('2027-03-17T12:00:00Z'))).toBe(false);
  });
});

describe('localTimeLabel', () => {
  it("shows the agent's local wall time and zone", () => {
    const denver = agent({ id: 'denver', timeZone: 'America/Denver' });
    expect(localTimeLabel(denver, utc('2027-03-15T14:30:00Z'))).toBe(
      'Mon 2027-03-15 08:30 America/Denver',
    );
  });
});
