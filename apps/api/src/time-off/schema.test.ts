import { describe, expect, it } from 'vitest';
import { datesWereSwapped } from './schema.js';

const row = (source_start: string, source_end: string, source_zone = 'America/New_York') => ({
  source_start,
  source_end,
  source_zone,
});

describe('datesWereSwapped (D2, DL-31)', () => {
  it('is true for the row the importer swapped: its raw dates are reversed', () => {
    expect(datesWereSwapped(row('2027-03-19', '2027-03-15'))).toBe(true);
    expect(datesWereSwapped(row('2027-03-17T17:00', '2027-03-17T12:00'))).toBe(true);
  });

  it('is false when the raw dates are in order or on the same day', () => {
    expect(datesWereSwapped(row('2027-03-15', '2027-03-19'))).toBe(false);
    expect(datesWereSwapped(row('2027-03-18', '2027-03-18'))).toBe(false);
    expect(datesWereSwapped(row('2027-03-17T12:00', '2027-03-17T17:00', 'Europe/Berlin'))).toBe(
      false,
    );
  });

  it('compares instants, not text, when the offsets differ', () => {
    // 22:00Z to 22:30Z: in order, although "23:00" sorts after "22:30" as text.
    expect(datesWereSwapped(row('2027-03-17T23:00:00+01:00', '2027-03-17T22:30:00Z'))).toBe(false);
  });

  it('is false for text it cannot read', () => {
    expect(datesWereSwapped(row('soon', '2027-03-15'))).toBe(false);
  });
});
