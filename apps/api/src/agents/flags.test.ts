import { describe, expect, it } from 'vitest';
import type { AgentRow } from '../import/normalize.js';
import { flagsAfterEdit } from './flags.js';

const agent = (patch: Partial<AgentRow> = {}): AgentRow => ({
  agent_id: '11111111-1111-4111-8111-111111111111',
  email: 'sofia.lindqvist@example.com',
  name: 'Sofia Lindqvist',
  level: 'L1',
  region: 'EMEA',
  time_zone: 'Europe/Berlin',
  severities: [1, 2, 3],
  skills: { 'security-access': 3, billing: 4 },
  weekly_hours: [{ weekday: 1, start_minute: 480, end_minute: 960 }],
  data_flags: ['TIME_ZONE_UNCONFIRMED'],
  updated_at: '2027-03-01 00:00:00.000',
  version: 1,
  is_deleted: 0,
  ...patch,
});

describe('flagsAfterEdit (DL-31)', () => {
  it('clears TIME_ZONE_UNCONFIRMED when the time zone changes', () => {
    expect(flagsAfterEdit(agent(), agent({ time_zone: 'Europe/Stockholm' }))).toEqual([]);
  });

  it('keeps a flag when its field is saved unchanged', () => {
    const edited = agent({
      name: 'Sofia L.',
      level: 'L2',
      severities: [2],
      skills: { billing: 1 },
    });
    expect(flagsAfterEdit(agent(), edited)).toEqual(['TIME_ZONE_UNCONFIRMED']);
  });

  it('keeps TIME_ZONE_UNCONFIRMED when the same zone is saved in another letter case', () => {
    expect(flagsAfterEdit(agent(), agent({ time_zone: 'europe/berlin' }))).toEqual([
      'TIME_ZONE_UNCONFIRMED',
    ]);
  });

  it('clears NO_SEVERITIES when the severities change', () => {
    const tunde = agent({ severities: [], data_flags: ['NO_SEVERITIES'] });
    expect(flagsAfterEdit(tunde, { ...tunde, severities: [3] })).toEqual([]);
    expect(flagsAfterEdit(tunde, { ...tunde, time_zone: 'Europe/London' })).toEqual([
      'NO_SEVERITIES',
    ]);
  });

  it('clears PROFICIENCY_CLAMPED when a proficiency changes or a skill is added or removed', () => {
    const arjun = agent({
      skills: { 'query-performance': 4, 'security-access': 5 },
      data_flags: ['PROFICIENCY_CLAMPED'],
    });
    const withSkills = (skills: Record<string, number>) =>
      flagsAfterEdit(arjun, { ...arjun, skills });
    expect(withSkills({ 'query-performance': 4, 'security-access': 4 })).toEqual([]);
    expect(withSkills({ 'query-performance': 4 })).toEqual([]);
    expect(withSkills({ 'query-performance': 4, 'security-access': 5, billing: 1 })).toEqual([]);
    expect(withSkills({ 'query-performance': 4, backups: 5 })).toEqual([]);
  });

  it('ignores the order of severities and skills', () => {
    const before = agent({
      severities: [1, 2, 3],
      data_flags: ['NO_SEVERITIES', 'PROFICIENCY_CLAMPED'],
    });
    const after = {
      ...before,
      severities: [3, 1, 2],
      skills: { billing: 4, 'security-access': 3 },
    };
    expect(flagsAfterEdit(before, after)).toEqual(['NO_SEVERITIES', 'PROFICIENCY_CLAMPED']);
  });

  it('clears only the flag whose field changed', () => {
    const before = agent({ data_flags: ['TIME_ZONE_UNCONFIRMED', 'PROFICIENCY_CLAMPED'] });
    expect(flagsAfterEdit(before, { ...before, time_zone: 'Europe/Stockholm' })).toEqual([
      'PROFICIENCY_CLAMPED',
    ]);
  });

  it('leaves TIME_OFF_DATES_SWAPPED alone: it is about time off, not a profile field', () => {
    const dev = agent({ data_flags: ['TIME_OFF_DATES_SWAPPED'] });
    const everything = { ...dev, time_zone: 'America/Chicago', severities: [1], skills: {} };
    expect(flagsAfterEdit(dev, everything)).toEqual(['TIME_OFF_DATES_SWAPPED']);
  });

  it('never adds a flag', () => {
    const clean = agent({ data_flags: [] });
    expect(flagsAfterEdit(clean, { ...clean, severities: [], time_zone: 'Europe/Paris' })).toEqual(
      [],
    );
  });
});
