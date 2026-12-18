import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { LevelBadge } from '../components/Badge.js';
import { Button } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { Field, inputClass } from '../components/Field.js';
import { PageHeader } from '../components/PageHeader.js';
import { EmptyState, QueryState } from '../components/States.js';
import { Table } from '../components/Table.js';
import { api } from '../lib/api.js';
import { reasonLabel } from '../lib/explanation.js';
import { criticalityLabel } from '../lib/labels.js';
import { addDays, rangeFromUrl, SCENARIO_WEEK, weekOf } from '../lib/week.js';

interface Load {
  totals: { decisions: number; assigned: number; sev12Assigned: number; escalated: number };
  agents: {
    id: string;
    name: string;
    level: string;
    region: string;
    assigned: number;
    sev12Assigned: number;
  }[];
}
interface Exclusions {
  reasons: { reason: string; exclusions: number; cases: number; agents: number }[];
}

interface Escalations {
  cells: { criticality: number; hour: number; cases: number; escalated: number; rate: number }[];
}

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

function Tile({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-5 shadow-card">
      <p className="text-small font-medium text-ink-soft">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 text-small text-ink-faint">{hint}</p>
    </div>
  );
}

/** #43, #37: load (Q1), exclusion reasons (Q2) and escalation rate (Q3), for a date range. */
export function ManagerPage() {
  const [params, setParams] = useSearchParams();
  const { first, last } = rangeFromUrl(params);
  // The API range is [from, to), so the last day runs to the next midnight (DL-34).
  const range = `from=${first}T00:00:00Z&to=${addDays(last, 1)}T00:00:00Z`;
  const load = useQuery({
    queryKey: ['analytics', 'load', range],
    queryFn: () => api.get<Load>(`/api/analytics/load?${range}`),
    placeholderData: (previous) => previous,
  });
  const exclusions = useQuery({
    queryKey: ['analytics', 'exclusions', range],
    queryFn: () => api.get<Exclusions>(`/api/analytics/exclusions?${range}`),
    placeholderData: (previous) => previous,
  });
  const escalations = useQuery({
    queryKey: ['analytics', 'escalations', range],
    queryFn: () => api.get<Escalations>(`/api/analytics/escalations?${range}`),
    placeholderData: (previous) => previous,
  });
  const setRange = (from: string, to: string) => {
    if (from !== '' && to !== '') setParams({ from, to }, { replace: true });
  };
  const thisWeek = weekOf(new Date().toISOString());
  const reversed = (params.get('from') ?? '') > (params.get('to') ?? '') && params.has('to');

  return (
    <>
      <PageHeader
        title="Manager view"
        lead="How the load is spread across agents, and why agents were left out of cases."
      />
      <div className="space-y-6">
        <Card>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-44">
              <Field label="First day (UTC)">
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    className={inputClass}
                    value={first}
                    max={last}
                    onChange={(e) => {
                      setRange(e.target.value, last);
                    }}
                  />
                )}
              </Field>
            </div>
            <div className="w-44">
              <Field
                label="Last day (UTC)"
                error={reversed ? 'Must not be before the first day.' : undefined}
              >
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    className={inputClass}
                    value={last}
                    min={first}
                    onChange={(e) => {
                      setRange(first, e.target.value);
                    }}
                  />
                )}
              </Field>
            </div>
            <Button
              className="mb-[1.6rem]"
              onClick={() => {
                setParams({}, { replace: true });
              }}
            >
              Scenario week
            </Button>
            <Button
              className="mb-[1.6rem]"
              onClick={() => {
                setRange(thisWeek, addDays(thisWeek, 6));
              }}
            >
              This week
            </Button>
            {first === SCENARIO_WEEK && last === addDays(SCENARIO_WEEK, 6) && (
              <p className="mb-[1.9rem] text-small text-ink-faint">Showing the scenario week.</p>
            )}
          </div>
        </Card>
        <QueryState query={load} loadingLabel="Loading the load per agent">
          {(data) => {
            const most = Math.max(1, ...data.agents.map((a) => a.assigned));
            return (
              <>
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Tile
                    label="Decisions"
                    value={data.totals.decisions}
                    hint="Cases routed in the range"
                  />
                  <Tile label="Assigned" value={data.totals.assigned} hint="Went to an agent" />
                  <Tile
                    label="Sev-1 and Sev-2 assigned"
                    value={data.totals.sev12Assigned}
                    hint="The urgent share of assigned"
                  />
                  <Tile
                    label="Escalated"
                    value={data.totals.escalated}
                    hint="Nobody was eligible"
                  />
                </div>
                <Card title="Load per agent">
                  {data.totals.decisions === 0 ? (
                    <EmptyState
                      title="No case was routed in this range"
                      hint="Choose other days, or go back to the scenario week."
                      action={
                        <Button
                          onClick={() => {
                            setParams({}, { replace: true });
                          }}
                        >
                          Scenario week
                        </Button>
                      }
                    />
                  ) : (
                    <>
                      <ul className="space-y-3">
                        {data.agents.map((a) => (
                          <li
                            key={a.id}
                            className="grid grid-cols-[14rem_1fr_11rem] items-center gap-4"
                          >
                            <span className="truncate font-medium">
                              {a.name} <LevelBadge level={a.level} />{' '}
                              <span className="text-small font-normal text-ink-faint">
                                {a.region}
                              </span>
                            </span>
                            <span
                              aria-hidden="true"
                              className="flex h-5 overflow-hidden rounded bg-canvas"
                            >
                              <span
                                className="bg-accent-strong"
                                style={{ width: `${String((a.sev12Assigned / most) * 100)}%` }}
                              />
                              <span
                                className="bg-accent/50"
                                style={{
                                  width: `${String(((a.assigned - a.sev12Assigned) / most) * 100)}%`,
                                }}
                              />
                            </span>
                            <span className="text-small tabular-nums text-ink-soft">
                              {plural(a.assigned, 'case')}, {a.sev12Assigned} Sev-1/2
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-small text-ink-soft">
                        <span className="flex items-center gap-2">
                          <span className="h-3 w-6 rounded bg-accent-strong" /> Sev-1 and Sev-2
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="h-3 w-6 rounded bg-accent/50" /> Sev-3
                        </span>
                      </p>
                    </>
                  )}
                </Card>
              </>
            );
          }}
        </QueryState>
        <Card title="Why agents were left out">
          <QueryState
            query={exclusions}
            loadingLabel="Loading the exclusion reasons"
            isEmpty={(d) => d.reasons.length === 0}
            empty={
              <EmptyState
                title="Nobody was left out in this range"
                hint="Reasons appear here once a case is routed and an agent at its level is not eligible."
              />
            }
          >
            {(data) => {
              const most = Math.max(1, ...data.reasons.map((r) => r.exclusions));
              return (
                <>
                  <ul className="space-y-3">
                    {data.reasons.map((r) => (
                      <li
                        key={r.reason}
                        className="grid grid-cols-[18rem_1fr_16rem] items-center gap-4"
                      >
                        <span className="font-medium">{reasonLabel(r.reason)}</span>
                        <span
                          aria-hidden="true"
                          className="flex h-5 overflow-hidden rounded bg-canvas"
                        >
                          <span
                            className="bg-warn/70"
                            style={{ width: `${String((r.exclusions / most) * 100)}%` }}
                          />
                        </span>
                        <span className="text-small tabular-nums text-ink-soft">
                          {plural(r.exclusions, 'time')}, {plural(r.cases, 'case')},{' '}
                          {plural(r.agents, 'agent')}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-5 text-small text-ink-faint">
                    Counted where an agent was checked at their own level. An agent left out for two
                    reasons counts under both.
                  </p>
                </>
              );
            }}
          </QueryState>
        </Card>
        <Card title="Escalation rate by criticality and hour">
          <QueryState
            query={escalations}
            loadingLabel="Loading the escalation rates"
            isEmpty={(d) => d.cells.length === 0}
            empty={
              <EmptyState
                title="No case was routed in this range"
                hint="Each hour of the day that had a case appears here, with the share that was escalated."
              />
            }
          >
            {(data) => (
              <>
                <div className="-mx-6">
                  <Table
                    caption="Escalation rate by account criticality and hour of the day"
                    columns={['Criticality', 'Hour (UTC)', 'Cases', 'Escalated', 'Rate']}
                  >
                    {data.cells.map((c) => (
                      <tr key={`${String(c.criticality)}-${String(c.hour)}`}>
                        <td>{criticalityLabel(c.criticality)}</td>
                        <td className="tabular-nums">{String(c.hour).padStart(2, '0')}:00</td>
                        <td className="tabular-nums">{c.cases}</td>
                        <td className="tabular-nums">{c.escalated}</td>
                        <td>
                          <span className="flex items-center gap-3">
                            <span className="w-10 tabular-nums">{Math.round(c.rate * 100)}%</span>
                            <span
                              aria-hidden="true"
                              className="flex h-3 w-32 overflow-hidden rounded bg-canvas"
                            >
                              <span
                                className="bg-danger/70"
                                style={{ width: `${String(c.rate * 100)}%` }}
                              />
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </div>
                <p className="mt-5 text-small text-ink-faint">
                  A case counts once, by its latest decision, in the hour it was received. Hours
                  with no case are not listed.
                </p>
              </>
            )}
          </QueryState>
        </Card>
      </div>
    </>
  );
}
