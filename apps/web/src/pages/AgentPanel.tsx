import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { Badge } from '../components/Badge.js';
import { Button } from '../components/Button.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { Field, inputClass } from '../components/Field.js';
import { AlertIcon } from '../components/icons.js';
import { useToast } from '../components/Toast.js';
import {
  EMPTY_AGENT,
  flagInfo,
  toAgentBody,
  toAgentForm,
  validateAgentForm,
  WEEKDAYS,
  type AgentDto,
  type AgentForm,
} from '../lib/agents.js';
import { api, ApiError, fieldErrors } from '../lib/api.js';
import { useSkills } from '../lib/skills.js';

/** The create and edit form for one agent (#39). `agent` is undefined for a new one. */
export function AgentPanel({ agent, onDone }: { agent: AgentDto | undefined; onDone: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { skills } = useSkills();
  const [current, setCurrent] = useState(agent);
  const [form, setForm] = useState<AgentForm>(
    agent === undefined ? EMPTY_AGENT : toAgentForm(agent),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['agents'] });
  const fail = (error: Error) => {
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
      setConflict(true);
      return;
    }
    const fields = fieldErrors(error);
    if (error instanceof ApiError && error.code === 'CONFLICT') fields.email = error.message;
    setErrors(fields);
    const shown = ['name', 'email', 'timeZone', 'weeklyHours'].some((f) => f in fields);
    if (!shown) {
      const first = Object.entries(fields)[0];
      toast('error', first === undefined ? error.message : `${first[0]} ${first[1]}`);
    }
  };
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      current === undefined
        ? api.post<AgentDto>('/api/agents', body)
        : api.put<AgentDto>(`/api/agents/${current.id}`, body),
    onSuccess: async (saved) => {
      await refresh();
      toast('success', `${saved.name} saved.`);
      onDone();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (a: AgentDto) =>
      api.del(`/api/agents/${a.id}?expectedVersion=${String(a.version)}`),
    onSuccess: async () => {
      await refresh();
      toast('success', `${current?.name ?? 'Agent'} deleted.`);
      onDone();
    },
    onError: (error) => {
      setConfirming(false);
      fail(error);
    },
  });
  const reload = useMutation({
    mutationFn: (id: string) => api.get<AgentDto>(`/api/agents/${id}`),
    onSuccess: async (latest) => {
      setCurrent(latest);
      setForm(toAgentForm(latest));
      setConflict(false);
      setErrors({});
      await refresh();
    },
    onError: (error) => {
      toast('error', error.message);
    },
  });

  const set = <K extends keyof AgentForm>(key: K, value: AgentForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setBlock = (index: number, change: Partial<AgentForm['weeklyHours'][number]>) => {
    set(
      'weeklyHours',
      form.weeklyHours.map((h, i) => (i === index ? { ...h, ...change } : h)),
    );
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = validateAgentForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    save.mutate(toAgentBody(form, current?.version));
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {conflict && current !== undefined && (
        <div role="alert" className="rounded-lg border border-warn/40 bg-warn-soft p-4">
          <p className="flex items-center gap-2 font-semibold">
            <AlertIcon />
            Someone else changed this agent
          </p>
          <p className="mt-1 text-ink-soft">
            Your changes were not saved, so nothing was overwritten. Load the latest version, then
            make your changes again.
          </p>
          <Button
            className="mt-3"
            busy={reload.isPending}
            busyLabel="Loading…"
            onClick={() => {
              reload.mutate(current.id);
            }}
          >
            Load the latest version
          </Button>
        </div>
      )}
      {current !== undefined && current.dataFlags.length > 0 && (
        <ul
          aria-label="Data to check"
          className="space-y-2 rounded-lg border border-line bg-canvas p-4"
        >
          {current.dataFlags.map((flag) => (
            <li key={flag}>
              <Badge tone="warn">{flagInfo(flag).label}</Badge>
              <p className="mt-1 text-small text-ink-soft">{flagInfo(flag).text}</p>
            </li>
          ))}
        </ul>
      )}
      <Field label="Name" error={errors.name}>
        {(control) => (
          <input
            {...control}
            className={inputClass}
            value={form.name}
            onChange={(e) => {
              set('name', e.target.value);
            }}
          />
        )}
      </Field>
      <Field label="Email" error={errors.email}>
        {(control) => (
          <input
            {...control}
            type="email"
            className={inputClass}
            value={form.email}
            onChange={(e) => {
              set('email', e.target.value);
            }}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Level">
          {(control) => (
            <select
              {...control}
              className={inputClass}
              value={form.level}
              onChange={(e) => {
                set('level', e.target.value);
              }}
            >
              {['L1', 'L2', 'L3'].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Region">
          {(control) => (
            <select
              {...control}
              className={inputClass}
              value={form.region}
              onChange={(e) => {
                set('region', e.target.value);
              }}
            >
              {['AMER', 'EMEA', 'APAC'].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field
        label="Time zone"
        hint="An IANA city zone such as Europe/Berlin."
        error={errors.timeZone}
      >
        {(control) => (
          <input
            {...control}
            className={inputClass}
            value={form.timeZone}
            onChange={(e) => {
              set('timeZone', e.target.value);
            }}
          />
        )}
      </Field>
      <fieldset>
        <legend className="mb-1.5 font-medium">Severities this agent takes</legend>
        <div className="flex gap-6">
          {[1, 2, 3].map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={form.severities.includes(s)}
                onChange={(e) => {
                  set(
                    'severities',
                    e.target.checked
                      ? [...form.severities, s]
                      : form.severities.filter((x) => x !== s),
                  );
                }}
              />
              Sev-{s}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 font-medium">Skills, from 1 (basic) to 5 (expert)</legend>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2">
          {skills.map((s) => (
            <label key={s.skill} className="flex items-center justify-between gap-2">
              {s.label}
              <select
                className={`${inputClass} w-24`}
                value={form.skills[s.skill] ?? 0}
                onChange={(e) => {
                  set('skills', { ...form.skills, [s.skill]: Number(e.target.value) });
                }}
              >
                <option value={0}>None</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset aria-describedby="hours-error">
        <legend className="mb-1.5 font-medium">
          Working hours, in the agent&apos;s local time
        </legend>
        <ul className="space-y-2">
          {form.weeklyHours.map((h, i) => (
            <li key={i} className="flex items-center gap-2">
              <select
                aria-label={`Block ${String(i + 1)} weekday`}
                className={`${inputClass} w-36`}
                value={h.weekday}
                onChange={(e) => {
                  setBlock(i, { weekday: Number(e.target.value) });
                }}
              >
                {WEEKDAYS.map((name, d) => (
                  <option key={name} value={d + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="time"
                aria-label={`Block ${String(i + 1)} start`}
                className={`${inputClass} w-28`}
                value={h.start}
                onChange={(e) => {
                  setBlock(i, { start: e.target.value });
                }}
              />
              <span className="text-ink-soft">to</span>
              <input
                type="time"
                aria-label={`Block ${String(i + 1)} end`}
                className={`${inputClass} w-28`}
                value={h.end}
                onChange={(e) => {
                  setBlock(i, { end: e.target.value });
                }}
              />
              <Button
                variant="quiet"
                aria-label={`Remove block ${String(i + 1)}`}
                onClick={() => {
                  set(
                    'weeklyHours',
                    form.weeklyHours.filter((_, x) => x !== i),
                  );
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-small text-ink-faint">
          An end before the start runs overnight into the next day.
        </p>
        <p id="hours-error" role="alert" className="text-small font-medium text-danger">
          {errors.weeklyHours}
        </p>
        <Button
          className="mt-2"
          onClick={() => {
            set('weeklyHours', [...form.weeklyHours, { weekday: 1, start: '09:00', end: '17:00' }]);
          }}
        >
          Add a block
        </Button>
      </fieldset>
      <div className="flex gap-3 border-t border-line pt-5">
        <Button type="submit" variant="primary" busy={save.isPending} disabled={conflict}>
          {current === undefined ? 'Create agent' : 'Save changes'}
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Cancel
        </Button>
        {current !== undefined && (
          <Button
            variant="danger"
            className="ml-auto"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Delete…
          </Button>
        )}
      </div>
      {current !== undefined && (
        <ConfirmDialog
          open={confirming}
          title={`Delete ${current.name}?`}
          body="The agent leaves the lists, availability and routing. Past decisions keep the name."
          confirmLabel="Delete agent"
          busy={remove.isPending}
          onCancel={() => {
            setConfirming(false);
          }}
          onConfirm={() => {
            remove.mutate(current);
          }}
        />
      )}
    </form>
  );
}
