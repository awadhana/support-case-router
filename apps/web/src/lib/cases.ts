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
  /** Text to find in the case id, account, title or owner (#64). Missing or empty means all. */
  q?: string;
}

const STATUSES: readonly string[] = ['ASSIGNED', 'ESCALATED', 'NOT_ROUTED'];

/** The filters live in the URL, so a filtered queue can be bookmarked and shared. */
export function filtersFromUrl(params: URLSearchParams): CaseFilters {
  const status = params.get('status') ?? '';
  const severity = Number(params.get('severity'));
  const q = (params.get('q') ?? '').trim();
  return {
    status: STATUSES.includes(status) ? (status as CaseStatus) : '',
    severity: [1, 2, 3].includes(severity) ? severity : 0,
    ...(q === '' ? {} : { q }),
  };
}

/** What the Owner column shows: the owner's name, or why there is none. */
export function ownerText(c: CaseDto): string {
  if (c.owner !== null) return c.owner.name ?? '';
  return c.status === 'ESCALATED' ? 'Escalation channel' : 'Nobody yet';
}

/** DL-50: the search finds any part of the case id, account, title or owner, in any letter case. */
function matchesSearch(c: CaseDto, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (needle === '') return true;
  return [c.id, c.account.name ?? '', c.title, ownerText(c)].some((text) =>
    text.toLowerCase().includes(needle),
  );
}

export const filterCases = (cases: CaseDto[], filters: CaseFilters): CaseDto[] =>
  cases.filter(
    (c) =>
      (filters.status === '' || c.status === filters.status) &&
      (filters.severity === 0 || c.severity === filters.severity) &&
      matchesSearch(c, filters.q ?? ''),
  );

/** The new case form as the user fills it in. */
export interface CaseForm {
  accountId: string;
  title: string;
  /** '' until one is chosen. */
  severity: string;
  skills: string[];
  /** A `datetime-local` value read as UTC; '' means now. */
  receivedAt: string;
}

/** What is missing, by the API's field name, so API errors land under the same fields. */
export function validateCaseForm(form: CaseForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.accountId === '') errors.accountId = 'Choose an account.';
  if (form.title.trim() === '') errors.title = 'Enter a title.';
  if (form.severity === '') errors.severity = 'Choose a severity.';
  if (form.skills.length === 0) errors.requiredSkills = 'Choose at least one skill.';
  return errors;
}

/** The body for `POST /api/cases`. Without a received time the server uses its clock (DL-25). */
export const toCaseBody = (form: CaseForm): Record<string, unknown> => ({
  accountId: form.accountId,
  title: form.title.trim(),
  severity: Number(form.severity),
  requiredSkills: form.skills,
  ...(form.receivedAt === '' ? {} : { receivedAt: `${form.receivedAt}:00Z` }),
});
