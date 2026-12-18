import type { Agent, SkillScore } from './types.js';

export const MAX_PROFICIENCY = 5;

/** Proficiency per required skill, missing = 0 (DL-05, DL-06, DL-19). */
export function skillScore(agent: Agent, requiredSkills: readonly string[]): SkillScore {
  const breakdown: Record<string, number> = {};
  let total = 0;
  for (const skill of requiredSkills) {
    const proficiency = agent.skills[skill] ?? 0;
    breakdown[skill] = proficiency;
    total += proficiency;
  }
  const max = MAX_PROFICIENCY * requiredSkills.length;
  return { breakdown, total, max, score: max === 0 ? 0 : total / max, noSkillMatch: total === 0 };
}
