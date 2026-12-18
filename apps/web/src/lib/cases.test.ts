import { describe, expect, it } from 'vitest';
import {
  filterCases,
  filtersFromUrl,
  toCaseBody,
  validateCaseForm,
  type CaseDto,
  type CaseForm,
} from './cases.js';

const kase = (id: string, status: CaseDto['status'], severity: number): CaseDto => ({
  id,
  title: id,
  severity,
  requiredSkills: [],
  receivedAt: '2027-03-17T15:30:00.000Z',
  account: { id: 'a', name: 'A', criticality: 1 },
  status,
  owner: null,
  decisionId: null,
  summary: null,
});
const cases = [kase('a', 'ASSIGNED', 1), kase('b', 'ESCALATED', 1), kase('c', 'ASSIGNED', 3)];
const ids = (list: CaseDto[]) => list.map((c) => c.id);

describe('case queue filters', () => {
  it('filters by outcome, by severity, by both, and by neither', () => {
    expect(ids(filterCases(cases, { status: '', severity: 0 }))).toEqual(['a', 'b', 'c']);
    expect(ids(filterCases(cases, { status: 'ASSIGNED', severity: 0 }))).toEqual(['a', 'c']);
    expect(ids(filterCases(cases, { status: '', severity: 1 }))).toEqual(['a', 'b']);
    expect(ids(filterCases(cases, { status: 'ASSIGNED', severity: 1 }))).toEqual(['a']);
  });

  it('reads the filters from the URL and ignores values it does not know', () => {
    expect(filtersFromUrl(new URLSearchParams('status=ESCALATED&severity=2'))).toEqual({
      status: 'ESCALATED',
      severity: 2,
    });
    expect(filtersFromUrl(new URLSearchParams('status=nope&severity=9'))).toEqual({
      status: '',
      severity: 0,
    });
  });
});

describe('case queue search (#64)', () => {
  const queue: CaseDto[] = [
    {
      ...kase('S2', 'ASSIGNED', 1),
      title: 'Replica out of sync',
      account: { id: 'g', name: 'Granite Payments', criticality: 5 },
      owner: { id: 'c', name: 'Carla Mendes' },
    },
    {
      ...kase('S3', 'ESCALATED', 2),
      title: 'Kafka consumer stalled',
      account: { id: 'f', name: 'Fjord Energy', criticality: 4 },
    },
    {
      ...kase('CASE-AB12CD', 'NOT_ROUTED', 3),
      title: 'Slow dashboard',
      account: { id: 'd', name: null, criticality: null },
    },
  ];
  const find = (q: string, status: CaseDto['status'] | '' = '') =>
    ids(filterCases(queue, { status, severity: 0, q }));

  it('matches any part of the case id, account, title or owner, in any letter case', () => {
    expect(find('s2')).toEqual(['S2']);
    expect(find('ab12')).toEqual(['CASE-AB12CD']);
    expect(find('granite')).toEqual(['S2']);
    expect(find('CONSUMER')).toEqual(['S3']);
    expect(find('mendes')).toEqual(['S2']);
  });

  it('matches what the Owner column shows when there is no owner', () => {
    expect(find('escalation channel')).toEqual(['S3']);
    expect(find('nobody')).toEqual(['CASE-AB12CD']);
  });

  it('finds every case for an empty or blank search, and none for text that is nowhere', () => {
    expect(find('')).toEqual(['S2', 'S3', 'CASE-AB12CD']);
    expect(find('   ')).toEqual(['S2', 'S3', 'CASE-AB12CD']);
    expect(find('zzz')).toEqual([]);
  });

  it('works together with the outcome filter', () => {
    expect(find('s', 'ESCALATED')).toEqual(['S3']);
  });

  it('reads the search from the URL as q, trimmed, and leaves it out when empty', () => {
    expect(filtersFromUrl(new URLSearchParams('q=%20Fjord%20&status=ESCALATED'))).toEqual({
      status: 'ESCALATED',
      severity: 0,
      q: 'Fjord',
    });
    expect(filtersFromUrl(new URLSearchParams('q='))).not.toHaveProperty('q');
  });
});

describe('new case form', () => {
  const form: CaseForm = {
    accountId: 'acc',
    title: '  Replica lag  ',
    severity: '2',
    skills: ['replication'],
    receivedAt: '',
  };

  it('names every missing field', () => {
    expect(validateCaseForm(form)).toEqual({});
    expect(
      validateCaseForm({ accountId: '', title: ' ', severity: '', skills: [], receivedAt: '' }),
    ).toEqual({
      accountId: 'Choose an account.',
      title: 'Enter a title.',
      severity: 'Choose a severity.',
      requiredSkills: 'Choose at least one skill.',
    });
  });

  it('builds the request body, reading the received time as UTC and leaving it out when empty', () => {
    expect(toCaseBody(form)).toEqual({
      accountId: 'acc',
      title: 'Replica lag',
      severity: 2,
      requiredSkills: ['replication'],
    });
    expect(toCaseBody({ ...form, receivedAt: '2027-03-17T15:30' }).receivedAt).toBe(
      '2027-03-17T15:30:00Z',
    );
  });
});
