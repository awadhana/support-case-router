import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LevelBadge } from '../components/Badge.js';
import { Button } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { Field, inputClass } from '../components/Field.js';
import { PlusIcon } from '../components/icons.js';
import { PageHeader } from '../components/PageHeader.js';
import { SidePanel } from '../components/SidePanel.js';
import { EmptyState, QueryState } from '../components/States.js';
import { Table } from '../components/Table.js';
import { useToast } from '../components/Toast.js';
import type { AvailabilityAgent } from '../lib/agents.js';
import { api, fieldErrors } from '../lib/api.js';
import { formatUtc, formatUtcDay, timeInZone, timeOffRange } from '../lib/time.js';
import { addDays, place, SCENARIO_WEEK, weekFromUrl, weekOf } from '../lib/week.js';

type TimeOff = AvailabilityAgent['timeOff'][number];
const REGIONS = ['AMER', 'EMEA', 'APAC'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HATCH =
  'repeating-linear-gradient(135deg, var(--color-warn-soft) 0 6px, color-mix(in srgb, var(--color-warn) 35%, white) 6px 9px)';

/** What a row's bars say, in words, for people who cannot see the timeline. */
const rowSummary = (a: AvailabilityAgent) =>
  `${a.name}. Working: ${
    a.blocks.length === 0
      ? 'not this week'
      : a.blocks.map((b) => `${formatUtc(b.start)} to ${formatUtc(b.end)}`).join('; ')
  }. Time off: ${
    a.timeOff.length === 0
      ? 'none'
      : a.timeOff
          .map(
            (t) =>
              `${formatUtc(t.startsAt)} to ${formatUtc(t.endsAt)}${t.note === '' ? '' : ` (${t.note})`}`,
          )
          .join('; ')
  }.`;

function Track({
  agent,
  from,
  to,
  now,
}: {
  agent: AvailabilityAgent;
  from: string;
  to: string;
  now: string;
}) {
  const nowAt = place(now, new Date(Date.parse(now) + 1).toISOString(), from, to);
  return (
    <div
      role="img"
      aria-label={rowSummary(agent)}
      className="relative h-10 overflow-hidden rounded-lg border border-line bg-canvas"
      style={{
        backgroundImage: 'linear-gradient(to right, var(--color-line) 1px, transparent 1px)',
        backgroundSize: `${String(100 / 7)}% 100%`,
      }}
    >
      {agent.blocks.map((b) => {
        const at = place(b.start, b.end, from, to);
        return (
          at && (
            <div
              key={b.start}
              title={`Working ${formatUtc(b.start)} to ${formatUtc(b.end)} (${timeInZone(b.start, agent.timeZone)} to ${timeInZone(b.end, agent.timeZone)} local)`}
              className="absolute inset-y-2 rounded bg-accent"
              style={{ left: `${String(at.left)}%`, width: `${String(at.width)}%` }}
            />
          )
        );
      })}
      {agent.timeOff.map((t) => {
        const at = place(t.startsAt, t.endsAt, from, to);
        return (
          at && (
            <div
              key={t.id}
              title={`Time off ${formatUtc(t.startsAt)} to ${formatUtc(t.endsAt)}${t.note === '' ? '' : `: ${t.note}`}`}
              className="absolute inset-y-0 flex items-center overflow-hidden border-x border-warn/60 px-2 text-small font-medium text-ink"
              style={{
                left: `${String(at.left)}%`,
                width: `${String(at.width)}%`,
                backgroundImage: HATCH,
                opacity: 0.9,
              }}
            >
              <span className="truncate rounded bg-surface/90 px-1.5">
                Time off{t.note === '' ? '' : `: ${t.note}`}
              </span>
            </div>
          )
        );
      })}
      {nowAt && (
        <div
          className="absolute inset-y-0 w-0.5 bg-danger"
          style={{ left: `${String(nowAt.left)}%` }}
        />
      )}
    </div>
  );
}

function AddTimeOff({
  agents,
  week,
  onDone,
}: {
  agents: AvailabilityAgent[];
  week: string;
  onDone: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ agentId: '', start: week, end: week, note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const add = useMutation({
    mutationFn: () => api.post('/api/time-off', form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['availability'] });
      toast('success', 'Time off added.');
      onDone();
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      setErrors(fields);
      if (Object.keys(fields).length === 0) toast('error', error.message);
    },
  });
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (form.agentId === '') found.agentId = 'Choose an agent.';
    if (form.end < form.start) found.end = 'The last day must not be before the first day.';
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate();
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <Field label="Agent" error={errors.agentId}>
        {(control) => (
          <select
            {...control}
            className={inputClass}
            value={form.agentId}
            onChange={(e) => {
              setForm({ ...form, agentId: e.target.value });
            }}
          >
            <option value="">Choose an agent</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="First day" error={errors.start}>
          {(control) => (
            <input
              {...control}
              type="date"
              className={inputClass}
              value={form.start}
              onChange={(e) => {
                setForm({ ...form, start: e.target.value });
              }}
            />
          )}
        </Field>
        <Field label="Last day" error={errors.end}>
          {(control) => (
            <input
              {...control}
              type="date"
              className={inputClass}
              value={form.end}
              onChange={(e) => {
                setForm({ ...form, end: e.target.value });
              }}
            />
          )}
        </Field>
      </div>
      <p className="text-small text-ink-faint">
        Whole days in the agent&apos;s own time zone, the last day included.
      </p>
      <Field label="Note (optional)" error={errors.note}>
        {(control) => (
          <input
            {...control}
            className={inputClass}
            maxLength={500}
            value={form.note}
            onChange={(e) => {
              setForm({ ...form, note: e.target.value });
            }}
          />
        )}
      </Field>
      <div className="flex gap-3 border-t border-line pt-5">
        <Button type="submit" variant="primary" busy={add.isPending}>
          Add time off
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** #40: who is working when, across regions, on one UTC week with time off marked. */
export function AvailabilityPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ entry: TimeOff; agent: AvailabilityAgent }>();
  const week = weekFromUrl(params.get('week'));
  const from = `${week}T00:00:00.000Z`;
  const to = `${addDays(week, 7)}T00:00:00.000Z`;
  const now = new Date().toISOString();
  const thisWeek = weekOf(now);
  const goTo = (w: string) => {
    setParams(w === SCENARIO_WEEK ? {} : { week: w }, { replace: true });
  };
  const availability = useQuery({
    queryKey: ['availability', week],
    queryFn: () =>
      api.get<{ agents: AvailabilityAgent[] }>(`/api/availability?from=${from}&to=${to}`),
    placeholderData: (previous) => previous,
  });
  const remove = useMutation({
    mutationFn: (t: TimeOff) =>
      api.del(`/api/time-off/${t.id}?expectedVersion=${String(t.version)}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['availability'] });
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
      toast('success', 'Time off removed.');
    },
    onError: (error) => {
      toast('error', error.message);
    },
    onSettled: () => {
      setRemoving(undefined);
    },
  });

  return (
    <>
      <PageHeader
        title="Availability"
        lead="Who is working when, and who is away. The timeline is in UTC; each agent's local hours are under their name."
        action={
          <Button
            variant="primary"
            onClick={() => {
              setAdding(true);
            }}
          >
            <PlusIcon />
            Add time off
          </Button>
        }
      />
      <div className="space-y-6">
        <Card padded={false}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-4">
            <Button
              onClick={() => {
                goTo(addDays(week, -7));
              }}
            >
              Previous week
            </Button>
            <Button
              onClick={() => {
                goTo(addDays(week, 7));
              }}
            >
              Next week
            </Button>
            <h2 aria-live="polite" className="text-section font-semibold">
              {formatUtcDay(from)} to {formatUtcDay(`${addDays(week, 6)}T00:00:00Z`)}
              {week === SCENARIO_WEEK && (
                <span className="font-normal text-ink-soft"> · scenario week</span>
              )}
              {week === thisWeek && <span className="font-normal text-ink-soft"> · this week</span>}
            </h2>
            <div className="ml-auto flex gap-3">
              <Button
                variant={week === SCENARIO_WEEK ? 'quiet' : 'secondary'}
                disabled={week === SCENARIO_WEEK}
                onClick={() => {
                  goTo(SCENARIO_WEEK);
                }}
              >
                Scenario week
              </Button>
              <Button
                variant={week === thisWeek ? 'quiet' : 'secondary'}
                disabled={week === thisWeek}
                onClick={() => {
                  goTo(thisWeek);
                }}
              >
                This week
              </Button>
            </div>
          </div>
          <QueryState
            query={availability}
            loadingLabel="Loading availability"
            isEmpty={(d) => d.agents.length === 0}
            empty={
              <EmptyState
                title="No agents yet"
                hint="Add agents on the Agents screen to see their hours here."
              />
            }
          >
            {(data) => (
              <div className="px-6 py-5">
                <div className="mb-2 grid grid-cols-[14rem_1fr] gap-4 text-small font-medium text-ink-soft">
                  <span>Agent</span>
                  <div className="grid grid-cols-7">
                    {DAYS.map((d, i) => (
                      <span key={d}>
                        {d} {formatUtcDay(`${addDays(week, i)}T00:00:00Z`).slice(0, 6)}
                      </span>
                    ))}
                  </div>
                </div>
                {REGIONS.map((region) => {
                  const rows = data.agents.filter((a) => a.region === region);
                  if (rows.length === 0) return null;
                  return (
                    <section key={region} aria-label={region} className="mt-4">
                      <h3 className="mb-2 text-small font-semibold uppercase tracking-wide text-ink-faint">
                        {region}
                      </h3>
                      <ul className="space-y-2">
                        {rows.map((a) => (
                          <li key={a.id} className="grid grid-cols-[14rem_1fr] items-center gap-4">
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {a.name} <LevelBadge level={a.level} />
                              </p>
                              <p className="truncate text-small text-ink-faint">
                                {a.blocks[0] === undefined
                                  ? 'No hours this week'
                                  : `${timeInZone(a.blocks[0].start, a.timeZone)} to ${timeInZone(a.blocks[0].end, a.timeZone)}`}{' '}
                                · {a.timeZone}
                              </p>
                            </div>
                            <Track agent={a} from={from} to={to} now={now} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
                <p className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-small text-ink-soft">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-6 rounded bg-accent" /> Working
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      className="h-3 w-6 rounded border border-warn/60"
                      style={{ backgroundImage: HATCH }}
                    />{' '}
                    Time off (striped)
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-0.5 bg-danger" /> Now
                    {week === thisWeek ? `, ${formatUtc(now)}` : ' (shown on this week only)'}
                  </span>
                </p>
              </div>
            )}
          </QueryState>
        </Card>
        {availability.data !== undefined && (
          <Card title="Time off in this week" padded={false}>
            {availability.data.agents.every((a) => a.timeOff.length === 0) ? (
              <EmptyState
                title="Nobody is away this week"
                hint="Add time off so routing skips an agent while they are away."
                action={
                  <Button
                    onClick={() => {
                      setAdding(true);
                    }}
                  >
                    Add time off
                  </Button>
                }
              />
            ) : (
              <Table
                caption="Time off in this week"
                columns={['Agent', 'From (local)', 'To (local)', 'Note', 'Actions']}
              >
                {availability.data.agents.flatMap((a) =>
                  a.timeOff.map((t) => (
                    <tr key={t.id}>
                      <td className="font-medium">{a.name}</td>
                      <td className="whitespace-nowrap">
                        {timeOffRange(t.startsAt, t.endsAt, a.timeZone).from}
                      </td>
                      <td className="whitespace-nowrap">
                        {timeOffRange(t.startsAt, t.endsAt, a.timeZone).until}
                      </td>
                      <td className="text-ink-soft">{t.note === '' ? 'No note' : t.note}</td>
                      <td className="text-right">
                        <Button
                          variant="quiet"
                          aria-label={`Remove time off for ${a.name}`}
                          onClick={() => {
                            setRemoving({ entry: t, agent: a });
                          }}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  )),
                )}
              </Table>
            )}
          </Card>
        )}
      </div>
      <SidePanel
        open={adding}
        title="Add time off"
        onClose={() => {
          setAdding(false);
        }}
      >
        <AddTimeOff
          agents={availability.data?.agents ?? []}
          week={week}
          onDone={() => {
            setAdding(false);
          }}
        />
      </SidePanel>
      <ConfirmDialog
        open={removing !== undefined}
        title={`Remove time off for ${removing?.agent.name ?? ''}?`}
        body="The agent can be assigned cases in this period again. Past decisions do not change."
        confirmLabel="Remove time off"
        busy={remove.isPending}
        onCancel={() => {
          setRemoving(undefined);
        }}
        onConfirm={() => {
          if (removing !== undefined) remove.mutate(removing.entry);
        }}
      />
    </>
  );
}
