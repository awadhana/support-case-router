import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, ButtonLink } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { Field, inputClass } from '../components/Field.js';
import { PageHeader } from '../components/PageHeader.js';
import { ErrorState } from '../components/States.js';
import { SkeletonRows } from '../components/Skeleton.js';
import { useToast } from '../components/Toast.js';
import { api, fieldErrors } from '../lib/api.js';
import { toCaseBody, validateCaseForm, type CaseForm } from '../lib/cases.js';
import { criticalityLabel } from '../lib/labels.js';

interface Account {
  id: string;
  name: string;
  criticality: number;
}
interface Skill {
  skill: string;
  label: string;
}
interface Created {
  case: { id: string };
  decision: { summary: string };
}

const EMPTY: CaseForm = { accountId: '', title: '', severity: '', skills: [], receivedAt: '' };

/** #41: create a case. It is routed at once, and the explanation opens next. */
export function NewCasePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CaseForm>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const options = useQuery({
    queryKey: ['case-form-options'],
    queryFn: async () => {
      const [accounts, skills] = await Promise.all([
        api.get<{ accounts: Account[] }>('/api/accounts'),
        api.get<{ skills: Skill[] }>('/api/skills'),
      ]);
      return { accounts: accounts.accounts, skills: skills.skills };
    },
  });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<Created>('/api/cases', body),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['cases'] });
      toast('success', `Case ${created.case.id} created. ${created.decision.summary}`);
      await navigate(`/cases/${encodeURIComponent(created.case.id)}`);
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      setErrors(fields);
      // A field error shows under its field; anything else has no field to sit under.
      if (Object.keys(fields).length === 0) toast('error', error.message);
    },
  });

  const set = <K extends keyof CaseForm>(key: K, value: CaseForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = validateCaseForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    create.mutate(toCaseBody(form));
  };

  return (
    <>
      <PageHeader
        title="New case"
        lead="The case is routed as soon as you create it. You will see who got it and why."
      />
      <Card>
        {options.isPending ? (
          <SkeletonRows rows={4} label="Loading the form" />
        ) : options.isError ? (
          <ErrorState error={options.error} onRetry={() => void options.refetch()} />
        ) : (
          <form onSubmit={submit} noValidate className="max-w-xl space-y-5">
            <Field label="Account" error={errors.accountId}>
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={form.accountId}
                  onChange={(e) => {
                    set('accountId', e.target.value);
                  }}
                >
                  <option value="">Choose an account</option>
                  {options.data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({criticalityLabel(a.criticality)})
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field
              label="Title"
              hint="What the customer reported, in one line."
              error={errors.title}
            >
              {(control) => (
                <input
                  {...control}
                  className={inputClass}
                  maxLength={300}
                  value={form.title}
                  onChange={(e) => {
                    set('title', e.target.value);
                  }}
                />
              )}
            </Field>
            <Field label="Severity" error={errors.severity}>
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={form.severity}
                  onChange={(e) => {
                    set('severity', e.target.value);
                  }}
                >
                  <option value="">Choose a severity</option>
                  <option value="1">Sev-1 (most urgent)</option>
                  <option value="2">Sev-2</option>
                  <option value="3">Sev-3</option>
                </select>
              )}
            </Field>
            <fieldset aria-describedby="skills-error">
              <legend className="mb-1.5 font-medium">Required skills</legend>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                {options.data.skills.map((s) => (
                  <label key={s.skill} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={form.skills.includes(s.skill)}
                      onChange={(e) => {
                        set(
                          'skills',
                          e.target.checked
                            ? [...form.skills, s.skill]
                            : form.skills.filter((k) => k !== s.skill),
                        );
                      }}
                    />
                    {s.label}
                  </label>
                ))}
              </div>
              <p
                id="skills-error"
                role="alert"
                className="mt-1.5 text-small font-medium text-danger"
              >
                {errors.requiredSkills}
              </p>
            </fieldset>
            <Field
              label="Received (UTC, optional)"
              hint="Leave empty to use the time now. Set it to replay a case from another moment."
              error={errors.receivedAt}
            >
              {(control) => (
                <input
                  {...control}
                  type="datetime-local"
                  className={inputClass}
                  value={form.receivedAt}
                  onChange={(e) => {
                    set('receivedAt', e.target.value);
                  }}
                />
              )}
            </Field>
            <div className="flex gap-3 pt-2">
              <Button type="submit" variant="primary" busy={create.isPending} busyLabel="Routing…">
                Create and route
              </Button>
              <ButtonLink to="/cases" variant="quiet">
                Cancel
              </ButtonLink>
            </div>
          </form>
        )}
      </Card>
    </>
  );
}
