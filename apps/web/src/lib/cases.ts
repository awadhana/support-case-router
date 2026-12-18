export type CaseStatus = 'ASSIGNED' | 'ESCALATED' | 'NOT_ROUTED';

/** One case as `GET /api/cases` returns it. */
export interface CaseDto {
  id: string;
  title: string;
  severity: number;
  requiredSkills: string[];
  receivedAt: string;
  account: { id: string; name: string | null; criticality: number | null };
  status: CaseStatus;
  owner: { id: string; name: string | null } | null;
  decisionId: string | null;
  summary: string | null;
}

export interface CaseFilters {
  /** Empty means every outcome. */
  status: CaseStatus | '';
  /** 0 means every severity. */
  severity: number;
}

const STATUSES: readonly string[] = ['ASSIGNED', 'ESCALATED', 'NOT_ROUTED'];

/** The filters live in the URL, so a filtered queue can be bookmarked and shared. */
export function filtersFromUrl(params: URLSearchParams): CaseFilters {
  const status = params.get('status') ?? '';
  const severity = Number(params.get('severity'));
  return {
    status: STATUSES.includes(status) ? (status as CaseStatus) : '',
    severity: [1, 2, 3].includes(severity) ? severity : 0,
  };
}

export const filterCases = (cases: CaseDto[], filters: CaseFilters): CaseDto[] =>
  cases.filter(
    (c) =>
      (filters.status === '' || c.status === filters.status) &&
      (filters.severity === 0 || c.severity === filters.severity),
  );

const UTC = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** An instant as "17 Mar 2027, 15:30 UTC" (DL-38: times are UTC and say so). */
export const formatUtc = (iso: string): string => `${UTC.format(new Date(iso))} UTC`;
