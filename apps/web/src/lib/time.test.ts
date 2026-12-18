import { describe, expect, it } from 'vitest';
import { formatInZone, formatLocalStamp, formatUtc, formatUtcDay, timeInZone } from './time.js';

describe('one date format', () => {
  it('shows an instant in UTC and says so', () => {
    expect(formatUtc('2027-03-17T15:30:00.000Z')).toBe('17 Mar 2027, 15:30 UTC');
    expect(formatUtc('2027-03-17T23:30:00-05:00')).toBe('18 Mar 2027, 04:30 UTC');
    expect(formatUtcDay('2027-03-17T15:30:00.000Z')).toBe('17 Mar 2027');
  });

  it('shows local times in the same shape', () => {
    expect(formatInZone('2027-03-17T15:30:00.000Z', 'America/Los_Angeles')).toBe(
      'Wed 17 Mar 2027, 08:30',
    );
    expect(timeInZone('2027-03-17T15:30:00.000Z', 'Asia/Kolkata')).toBe('21:00');
    expect(formatLocalStamp('Wed 2027-03-17 08:30 America/Los_Angeles')).toEqual({
      time: 'Wed 17 Mar 2027, 08:30',
      zone: 'America/Los_Angeles',
    });
  });
});
