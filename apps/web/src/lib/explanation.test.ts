import { describe, expect, it } from 'vitest';
import {
  explainSteps,
  reasonLabel,
  splitCandidates,
  type CandidateDto,
  type DecisionDto,
} from './explanation.js';

const cand = (name: string, over: Partial<CandidateDto> = {}): CandidateDto => ({
  agentId: name,
  agentName: name,
  stage: 'PRIMARY',
  targetLevel: 'L2',
  localTime: 'Wed 2027-03-17 08:30 America/Los_Angeles',
  eligible: false,
  exclusionReasons: ['NOT_WORKING'],
  skillBreakdown: { replication: 0 },
  scorePercent: 0,
  noSkillMatch: false,
  assignments7d: 0,
  lastAssignedAt: null,
  rank: null,
  won: false,
  ...over,
});
const win = { eligible: true, exclusionReasons: [], rank: 1, won: true, scorePercent: 80 };
const decision = (over: Partial<DecisionDto>): DecisionDto => ({
  id: 'd',
  decidedAt: '2027-03-17T15:30:00.000Z',
  trigger: 'CREATED',
  criticality: 5,
  severity: 1,
  targetLevel: 'L2',
  outcome: 'ASSIGNED',
  stage: 'PRIMARY',
  winner: { id: 'Carla', name: 'Carla' },
  summary: '',
  notifications: [],
  candidates: [],
  ...over,
});
const texts = (d: DecisionDto) => explainSteps(d).map((s) => s.text);

describe('routing explanation', () => {
  it('walks from criticality to level to filters to the winner', () => {
    const d = decision({
      candidates: [
        cand('Carla', win),
        cand('Omar'),
        cand('Arjun', { exclusionReasons: ['NOT_WORKING', 'EMEA_L1_SEV2_AFTER_15'] }),
        cand('Ada', { exclusionReasons: ['WRONG_LEVEL', 'ON_TIME_OFF'] }),
      ],
    });
    expect(explainSteps(d).map((s) => s.title)).toEqual([
      'Criticality',
      'Level',
      'Filters',
      'Winner',
    ]);
    expect(texts(d)).toEqual([
      'The account has criticality 5.',
      'Criticality 4 to 5 goes to L2. Severity (Sev-1) never changes the level.',
      '1 of 3 L2 agents was eligible. The others were left out: not working (2), no Sev-2 for EMEA L1 after 15:00 (1).',
      'Carla ranked first of 1 eligible agent, with a skill match of 80%.',
    ]);
  });

  it('says so when the level had nobody and L3 took the case, and when nobody did', () => {
    const fallback = decision({
      criticality: 0,
      targetLevel: 'L1',
      stage: 'L3_FALLBACK',
      winner: { id: 'Mei', name: 'Mei' },
      candidates: [
        cand('Liam', { targetLevel: 'L1' }),
        cand('Mei', { targetLevel: 'L1', exclusionReasons: ['WRONG_LEVEL'] }),
        cand('Mei', { ...win, stage: 'L3_FALLBACK', targetLevel: 'L3' }),
      ],
    });
    expect(texts(fallback)).toEqual([
      'The account has no criticality specified, which routes like 1 to 3.',
      'Criticality 0 to 3 goes to L1. Severity (Sev-1) never changes the level.',
      '0 of 1 L1 agents was eligible. The others were left out: not working (1). ' +
        'So the L3 agents were checked with the same filters: 1 of 1 was eligible.',
      'Mei ranked first of 1 eligible agent, with a skill match of 80%.',
    ]);
    expect(splitCandidates(fallback).ranked.map((c) => c.agentName)).toEqual(['Mei']);
    expect(splitCandidates(fallback).excluded.map((c) => c.agentName)).toEqual(['Liam']);

    const none = decision({
      outcome: 'ESCALATED',
      stage: 'NONE',
      winner: null,
      notifications: [
        { channel: 'ESCALATION_CHANNEL', agentId: null, urgent: true, status: 'MOCKED' },
      ],
      candidates: [cand('Omar'), cand('Mei', { stage: 'L3_FALLBACK', targetLevel: 'L3' })],
    });
    expect(explainSteps(none)[3]).toEqual({
      title: 'Escalation',
      text: 'Nobody was eligible, so the case went to the escalation channel, marked urgent.',
    });
  });

  it('names every exclusion code in plain words', () => {
    expect(
      [
        'WRONG_LEVEL',
        'NOT_WORKING',
        'ON_TIME_OFF',
        'SEVERITY_NOT_ALLOWED',
        'EMEA_L1_SEV2_AFTER_15',
      ].map(reasonLabel),
    ).toEqual([
      'Other level',
      'Not working',
      'On time off',
      'Severity not allowed',
      'No Sev-2 for EMEA L1 after 15:00',
    ]);
  });
});
