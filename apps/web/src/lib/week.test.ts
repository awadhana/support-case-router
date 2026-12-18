import { describe, expect, it } from 'vitest';
import { addDays, place, weekFromUrl, weekOf } from './week.js';

describe('week timeline', () => {
  it('finds the Monday of a week in UTC, also from a Sunday', () => {
    expect(weekOf('2027-03-17T15:30:00Z')).toBe('2027-03-15');
    expect(weekOf('2027-03-21T23:59:00Z')).toBe('2027-03-15');
    expect(weekOf('2027-03-15T00:00:00Z')).toBe('2027-03-15');
    expect(addDays('2027-03-29', 7)).toBe('2027-04-05');
  });

  it('opens on the scenario week unless the URL names another', () => {
    expect(weekFromUrl(null)).toBe('2027-03-15');
    expect(weekFromUrl('nonsense')).toBe('2027-03-15');
    expect(weekFromUrl('2026-12-18')).toBe('2026-12-14');
  });

  it('places a span on the track and cuts it at the edges', () => {
    const week = ['2027-03-15T00:00:00Z', '2027-03-22T00:00:00Z'] as const;
    expect(place('2027-03-15T00:00:00Z', '2027-03-16T00:00:00Z', ...week)?.width).toBeCloseTo(
      100 / 7,
    );
    expect(place('2027-03-14T00:00:00Z', '2027-03-18T12:00:00Z', ...week)).toEqual({
      left: 0,
      width: 50,
    });
    expect(place('2027-03-10T00:00:00Z', '2027-03-12T00:00:00Z', ...week)).toBeUndefined();
  });
});
