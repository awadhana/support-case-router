import { describe, expect, it } from 'vitest';
import { skillScore } from './scoring.js';
import { agent } from './test/fixtures.js';

describe('skillScore (#23, DL-05, DL-06, DL-19)', () => {
  const arjun = agent({ id: 'arjun', skills: { 'query-performance': 4, 'security-access': 5 } });

  it('scores one skill as proficiency out of 5', () => {
    expect(skillScore(arjun, ['security-access'])).toEqual({
      breakdown: { 'security-access': 5 },
      total: 5,
      max: 5,
      score: 1,
      noSkillMatch: false,
    });
  });

  it('counts a missing skill as 0 and averages over the required skills', () => {
    expect(skillScore(arjun, ['kafka-integration', 'security-access'])).toEqual({
      breakdown: { 'kafka-integration': 0, 'security-access': 5 },
      total: 5,
      max: 10,
      score: 0.5,
      noSkillMatch: false,
    });
  });

  it('flags NO_SKILL_MATCH when none of the required skills match', () => {
    expect(skillScore(arjun, ['billing'])).toEqual({
      breakdown: { billing: 0 },
      total: 0,
      max: 5,
      score: 0,
      noSkillMatch: true,
    });
  });

  it('keeps the total a whole number and the score unrounded', () => {
    const three = agent({ id: 'three', skills: { a: 1, b: 1, c: 2 } });
    const result = skillScore(three, ['a', 'b', 'c']);
    expect(result.total).toBe(4);
    expect(Number.isInteger(result.total)).toBe(true);
    expect(result.score).toBe(4 / 15);
  });
});
