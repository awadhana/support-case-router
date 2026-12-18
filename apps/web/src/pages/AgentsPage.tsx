import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, LevelBadge } from '../components/Badge.js';
import { Button } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { Field, inputClass } from '../components/Field.js';
import { PlusIcon } from '../components/icons.js';
import { PageHeader } from '../components/PageHeader.js';
import { SidePanel } from '../components/SidePanel.js';
import { EmptyState, QueryState } from '../components/States.js';
import { Table } from '../components/Table.js';
import {
  flagInfo,
  SHIFT_LABEL,
  shiftState,
  topSkills,
  type AgentDto,
  type AvailabilityAgent,
} from '../lib/agents.js';
import { api } from '../lib/api.js';
import { useSkills } from '../lib/skills.js';
import { timeInZone } from '../lib/time.js';
import { AgentPanel } from './AgentPanel.js';

const SHIFT_TONE = { ON_SHIFT: 'ok', ON_TIME_OFF: 'warn', OFF_SHIFT: 'neutral' } as const;

/** #39: who can take cases, who is working right now, and a panel to edit a profile. */
export function AgentsPage() {
  const [params, setParams] = useSearchParams();
  const { skills, label } = useSkills();
  // undefined: closed, null: a new agent, else the agent being edited.
  const [editing, setEditing] = useState<AgentDto | null>();
  const filter = new URLSearchParams();
  for (const name of ['q', 'level', 'region', 'skill']) {
    const value = params.get(name) ?? '';
    if (value !== '') filter.set(name, value);
  }
  const query = filter.toString();
  const agents = useQuery({
    queryKey: ['agents', query],
    queryFn: () => api.get<{ agents: AgentDto[] }>(`/api/agents${query === '' ? '' : `?${query}`}`),
    placeholderData: (previous) => previous,
  });
  // The server works out who is on shift (DL-03), asked again every minute.
  const now = useQuery({
    queryKey: ['agents', 'now'],
    queryFn: async () => {
      const at = new Date();
      const to = new Date(at.getTime() + 60_000);
      const answer = await api.get<{ agents: AvailabilityAgent[] }>(
        `/api/availability?from=${at.toISOString()}&to=${to.toISOString()}`,
      );
      return { at: at.toISOString(), byId: new Map(answer.agents.map((a) => [a.id, a])) };
    },
    refetchInterval: 60_000,
  });
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const select = (name: string, text: string, all: string, options: [string, string][]) => (
    <div className="w-40">
      <Field label={text}>
        {(control) => (
          <select
            {...control}
            className={inputClass}
            value={params.get(name) ?? ''}
            onChange={(e) => {
              set(name, e.target.value);
            }}
          >
            <option value="">{all}</option>
            {options.map(([value, shown]) => (
              <option key={value} value={value}>
                {shown}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Agents"
        lead="Who can take cases, and who is working right now."
        action={
          <Button
            variant="primary"
            onClick={() => {
              setEditing(null);
            }}
          >
            <PlusIcon />
            New agent
          </Button>
        }
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-4 border-b border-line px-6 py-4">
          <div className="w-64">
            <Field label="Search">
              {(control) => (
                <input
                  {...control}
                  type="search"
                  placeholder="Name or email"
                  className={inputClass}
                  value={params.get('q') ?? ''}
                  onChange={(e) => {
                    set('q', e.target.value);
                  }}
                />
              )}
            </Field>
          </div>
          {select('level', 'Level', 'All levels', [
            ['L1', 'L1'],
            ['L2', 'L2'],
            ['L3', 'L3'],
          ])}
          {select('region', 'Region', 'All regions', [
            ['AMER', 'AMER'],
            ['EMEA', 'EMEA'],
            ['APAC', 'APAC'],
          ])}
          {select(
            'skill',
            'Skill',
            'All skills',
            skills.map((s) => [s.skill, s.label]),
          )}
          {query !== '' && (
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
        </div>
        <QueryState
          query={agents}
          loadingLabel="Loading agents"
          isEmpty={(d) => d.agents.length === 0}
          empty={
            query === '' ? (
              <EmptyState
                title="No agents yet"
                hint="Add the first agent so cases have someone to go to."
                action={
                  <Button
                    variant="primary"
                    onClick={() => {
                      setEditing(null);
                    }}
                  >
                    New agent
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="No agent matches"
                hint="Try another name, or clear the filters to see everyone."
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
            )
          }
        >
          {(data) => (
            <Table
              caption="Agents"
              columns={['Agent', 'Right now', 'Level', 'Region', 'Severities', 'Top skills']}
            >
              {data.agents.map((a) => {
                const state =
                  now.data === undefined
                    ? undefined
                    : shiftState(now.data.byId.get(a.id), now.data.at);
                return (
                  <tr
                    key={a.id}
                    onClick={() => {
                      setEditing(a);
                    }}
                    className="cursor-pointer align-top transition-colors hover:bg-canvas"
                  >
                    <td>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(a);
                        }}
                        className="font-medium text-accent-strong hover:underline"
                      >
                        {a.name}
                      </button>
                      <p className="text-small text-ink-faint">{a.email}</p>
                      {a.dataFlags.length > 0 && (
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {a.dataFlags.map((flag) => (
                            <span key={flag} title={flagInfo(flag).text}>
                              <Badge tone="warn">{flagInfo(flag).label}</Badge>
                            </span>
                          ))}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {state !== undefined && (
                        <Badge tone={SHIFT_TONE[state]}>{SHIFT_LABEL[state]}</Badge>
                      )}
                      <p className="mt-1 text-small text-ink-faint">
                        {now.data === undefined
                          ? ''
                          : `${timeInZone(now.data.at, a.timeZone)} in ${a.timeZone}`}
                      </p>
                    </td>
                    <td>
                      <LevelBadge level={a.level} />
                    </td>
                    <td className="text-ink-soft">{a.region}</td>
                    <td className="whitespace-nowrap">
                      {a.severities.length === 0 ? (
                        <span className="text-ink-soft">None</span>
                      ) : (
                        [...a.severities]
                          .sort()
                          .map((s) => `Sev-${String(s)}`)
                          .join(', ')
                      )}
                    </td>
                    <td>
                      {topSkills(a.skills, 3).map(([skill, level]) => (
                        <p key={skill} className="whitespace-nowrap">
                          {label(skill)} <span className="text-ink-faint">{level}/5</span>
                        </p>
                      ))}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </QueryState>
      </Card>
      <SidePanel
        open={editing !== undefined}
        title={editing == null ? 'New agent' : `Edit ${editing.name}`}
        onClose={() => {
          setEditing(undefined);
        }}
      >
        <AgentPanel
          key={editing?.id ?? 'new'}
          agent={editing ?? undefined}
          onDone={() => {
            setEditing(undefined);
          }}
        />
      </SidePanel>
    </>
  );
}
