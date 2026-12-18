import { describe, expect, it } from 'vitest';
import { toCounts } from './analytics.js';

describe('analytics repo', () => {
  it('turns a count that ClickHouse sent as text into a number', () => {
    expect(
      toCounts({ name: 'Liam', assigned: '4', sev12_assigned: 1 }, ['assigned', 'sev12_assigned']),
    ).toEqual({
      name: 'Liam',
      assigned: 4,
      sev12_assigned: 1,
    });
  });
});
