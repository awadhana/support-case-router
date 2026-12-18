import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CriticalityBadge, OutcomeBadge, SeverityBadge } from '../components/Badge.js';
import { Button, ButtonLink } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { Field, inputClass } from '../components/Field.js';
import { PageHeader } from '../components/PageHeader.js';
import { EmptyState, QueryState } from '../components/States.js';
import { Table } from '../components/Table.js';
import { api } from '../lib/api.js';
import { filterCases, filtersFromUrl, ownerText, type CaseDto } from '../lib/cases.js';
import { formatUtc } from '../lib/time.js';

/** Who has the case: the owner, or in words why there is none. */
function Owner({ kase }: { kase: CaseDto }) {
  if (kase.owner !== null) return <span className="font-medium">{kase.owner.name}</span>;
  return <span className="text-ink-soft">{ownerText(kase)}</span>;
}

/** #41: every case with its outcome and owner. A row opens the routing explanation. */
export function CasesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = filtersFromUrl(params);
  const cases = useQuery({
    queryKey: ['cases'],
    queryFn: () => api.get<{ cases: CaseDto[] }>('/api/cases'),
  });
  const setFilter = (name: 'status' | 'severity' | 'q', value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const filtered =
    filters.status !== '' || filters.severity !== 0 || (params.get('q') ?? '') !== '';

  return (
    <>
      <PageHeader
        title="Cases"
        lead="Who has each case, and why. Open a case to see the full routing explanation."
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-4 border-b border-line px-6 py-4">
          <div className="w-64">
            <Field label="Search">
              {(control) => (
                <input
                  {...control}
                  type="search"
                  placeholder="Case, account, title or owner"
                  className={inputClass}
                  value={params.get('q') ?? ''}
                  onChange={(e) => {
                    setFilter('q', e.target.value);
                  }}
                />
              )}
            </Field>
          </div>
          <div className="w-44">
            <Field label="Outcome">
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={filters.status}
                  onChange={(e) => {
                    setFilter('status', e.target.value);
                  }}
                >
                  <option value="">All outcomes</option>
                  <option value="ASSIGNED">Assigned</option>
                  <option value="ESCALATED">Escalated</option>
                  <option value="NOT_ROUTED">Not routed</option>
                </select>
              )}
            </Field>
          </div>
          <div className="w-44">
            <Field label="Severity">
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={filters.severity === 0 ? '' : String(filters.severity)}
                  onChange={(e) => {
                    setFilter('severity', e.target.value);
                  }}
                >
                  <option value="">All severities</option>
                  <option value="1">Sev-1</option>
                  <option value="2">Sev-2</option>
                  <option value="3">Sev-3</option>
                </select>
              )}
            </Field>
          </div>
          {filtered && (
            <Button
              variant="quiet"
              className="mb-[1.6rem]"
              onClick={() => {
                setParams({}, { replace: true });
              }}
            >
              Clear filters
            </Button>
          )}
          <p aria-live="polite" className="mb-[1.9rem] ml-auto text-small text-ink-faint">
            {cases.data === undefined
              ? ''
              : `${String(filterCases(cases.data.cases, filters).length)} of ${String(cases.data.cases.length)} cases`}
          </p>
        </div>
        <QueryState
          query={cases}
          loadingLabel="Loading cases"
          isEmpty={(d) => d.cases.length === 0}
          empty={
            <EmptyState
              title="No cases yet"
              hint="Create the first case. It is routed at once, and you will see who got it and why."
              action={
                <ButtonLink to="/cases/new" variant="primary">
                  New case
                </ButtonLink>
              }
            />
          }
        >
          {(data) => {
            const shown = filterCases(data.cases, filters);
            if (shown.length === 0) {
              return (
                <EmptyState
                  title="No case matches these filters"
                  hint="Change the search, choose another outcome or severity, or clear the filters to see every case."
                  action={
                    <Button
                      onClick={() => {
                        setParams({}, { replace: true });
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              );
            }
            return (
              <Table
                caption="Cases, newest first"
                columns={['Case', 'Severity', 'Criticality', 'Outcome', 'Owner', 'Received']}
              >
                {shown.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => void navigate(`/cases/${encodeURIComponent(c.id)}`)}
                    className="cursor-pointer align-top transition-colors hover:bg-canvas"
                  >
                    <td className="w-full max-w-0">
                      <Link
                        to={`/cases/${encodeURIComponent(c.id)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                        className="font-medium text-accent-strong hover:underline"
                      >
                        {c.id}
                      </Link>
                      <span className="text-ink-soft">
                        {' '}
                        · {c.account.name ?? 'Deleted account'}
                      </span>
                      <p className="truncate">{c.title}</p>
                      <p className="truncate text-small text-ink-faint">
                        {c.summary ??
                          'No decision is stored. The case is routed at the next API start.'}
                      </p>
                    </td>
                    <td>
                      <SeverityBadge severity={c.severity} />
                    </td>
                    <td>
                      <CriticalityBadge criticality={c.account.criticality} />
                    </td>
                    <td>
                      <OutcomeBadge outcome={c.status} />
                    </td>
                    <td className="whitespace-nowrap">
                      <Owner kase={c} />
                    </td>
                    <td className="whitespace-nowrap text-ink-soft">{formatUtc(c.receivedAt)}</td>
                  </tr>
                ))}
              </Table>
            );
          }}
        </QueryState>
      </Card>
    </>
  );
}
