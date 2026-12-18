import { describe, expect, it } from 'vitest';
import {
  filterCases,
  filtersFromUrl,
  formatUtc,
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

  it('shows an instant in UTC and says so', () => {
    expect(formatUtc('2027-03-17T15:30:00.000Z')).toBe('17 Mar 2027, 15:30 UTC');
    expect(formatUtc('2027-03-17T23:30:00-05:00')).toBe('18 Mar 2027, 04:30 UTC');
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
