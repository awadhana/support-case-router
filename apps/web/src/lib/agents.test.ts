import { describe, expect, it } from 'vitest';
import {
  EMPTY_AGENT,
  shiftState,
  toAgentBody,
  topSkills,
  validateAgentForm,
  type AvailabilityAgent,
} from './agents.js';

const agent: AvailabilityAgent = {
  id: 'a',
  name: 'A',
  level: 'L1',
  region: 'EMEA',
  timeZone: 'Europe/Berlin',
  blocks: [{ start: '2027-03-15T08:00:00.000Z', end: '2027-03-15T16:00:00.000Z' }],
  timeOff: [],
};

describe('agents', () => {
  it('is on shift inside a block, start included and end excluded, unless on time off', () => {
    expect(shiftState(agent, '2027-03-15T08:00:00.000Z')).toBe('ON_SHIFT');
    expect(shiftState(agent, '2027-03-15T16:00:00.000Z')).toBe('OFF_SHIFT');
    const away = {
      ...agent,
      timeOff: [
        {
          id: 't',
          agentId: 'a',
          startsAt: '2027-03-15T00:00:00.000Z',
          endsAt: '2027-03-16T00:00:00.000Z',
          note: '',
          version: 1,
        },
      ],
    };
    expect(shiftState(away, '2027-03-15T09:00:00.000Z')).toBe('ON_TIME_OFF');
    expect(shiftState(undefined, '2027-03-15T09:00:00.000Z')).toBe('OFF_SHIFT');
  });

  it('lists the strongest skills first', () => {
    expect(topSkills({ billing: 2, backups: 5, upgrades: 5, ingestion: 1 }, 3)).toEqual([
      ['backups', 5],
      ['upgrades', 5],
      ['billing', 2],
    ]);
  });

  it('validates the form and leaves skills at 0 out of the body', () => {
    expect(validateAgentForm({ ...EMPTY_AGENT, name: 'A', email: 'a@example.com' })).toEqual({});
    expect(Object.keys(validateAgentForm({ ...EMPTY_AGENT, weeklyHours: [] }))).toEqual([
      'name',
      'email',
      'weeklyHours',
    ]);
    const body = toAgentBody(
      { ...EMPTY_AGENT, name: ' A ', email: 'a@example.com', skills: { billing: 3, backups: 0 } },
      4,
    );
    expect(body).toMatchObject({ name: 'A', skills: { billing: 3 }, expectedVersion: 4 });
  });
});
