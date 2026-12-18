import { useQuery } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import {
  Badge,
  CriticalityBadge,
  LevelBadge,
  OutcomeBadge,
  SeverityBadge,
} from '../components/Badge.js';
import { Button } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { Field, inputClass } from '../components/Field.js';
import { PageHeader } from '../components/PageHeader.js';
import { SkeletonRows } from '../components/Skeleton.js';
import { EmptyState, ErrorState, QueryState } from '../components/States.js';
import { Table } from '../components/Table.js';
import { useToast } from '../components/Toast.js';
import { api, ApiError } from '../lib/api.js';

interface AgentsAnswer {
  agents: { id: string; name: string; level: string; region: string }[];
}

/** Every shared piece in one place, so the visual system can be checked at a glance. */
export function ComponentsPage() {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const agents = useQuery({
    queryKey: ['agents', 'sample'],
    queryFn: () => api.get<AgentsAnswer>('/api/agents'),
  });

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (name.trim() === '') {
      setError('Enter a name.');
      return;
    }
    setError(undefined);
    toast('success', `Saved "${name.trim()}" (nothing was stored, this is a sample).`);
  };

  return (
    <>
      <PageHeader
        title="Components"
        lead="The shared pieces every screen is built from. Nothing on this page changes data."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Status as text and colour">
          <div className="flex flex-wrap gap-2">
            <SeverityBadge severity={1} />
            <SeverityBadge severity={2} />
            <SeverityBadge severity={3} />
            <LevelBadge level="L1" />
            <LevelBadge level="L2" />
            <LevelBadge level="L3" />
            <OutcomeBadge outcome="ASSIGNED" />
            <OutcomeBadge outcome="ESCALATED" />
            <OutcomeBadge outcome={null} />
            <CriticalityBadge criticality={0} />
            <CriticalityBadge criticality={3} />
            <CriticalityBadge criticality={5} />
            <Badge>Neutral</Badge>
          </div>
        </Card>

        <Card title="Buttons, toast and confirm">
          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              onClick={() => {
                toast('success', 'Agent saved.');
              }}
            >
              Save (toast)
            </Button>
            <Button
              onClick={() => {
                toast('error', 'The agent was changed by someone else.');
              }}
            >
              Error toast
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirming(true);
              }}
            >
              Delete…
            </Button>
            <Button busy>Save</Button>
          </div>
          <ConfirmDialog
            open={confirming}
            title="Delete this agent?"
            body="The agent leaves lists, availability and routing. Past decisions keep the name."
            confirmLabel="Delete agent"
            onCancel={() => {
              setConfirming(false);
            }}
            onConfirm={() => {
              setConfirming(false);
              toast('success', 'Agent deleted (sample only).');
            }}
          />
        </Card>

        <Card title="Form with an inline error">
          <form onSubmit={submit} noValidate className="space-y-4">
            <Field label="Name" hint="Leave it empty and save to see the error." error={error}>
              {(control) => (
                <input
                  {...control}
                  className={inputClass}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                />
              )}
            </Field>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </form>
        </Card>

        <Card title="Loading: a skeleton, not a spinner" padded={false}>
          <SkeletonRows rows={3} />
        </Card>

        <Card title="Empty: says what to do next" padded={false}>
          <EmptyState
            title="No time off yet"
            hint="Add the first entry so routing skips this agent while they are away."
            action={<Button variant="primary">Add time off</Button>}
          />
        </Card>

        <Card title="Error: the API's message and a way back" padded={false}>
          <ErrorState
            error={new ApiError(503, 'CLICKHOUSE_UNAVAILABLE', 'ClickHouse did not answer.')}
            onRetry={() => {
              toast('success', 'Tried again (sample only).');
            }}
          />
        </Card>

        <div className="lg:col-span-2">
          <Card title="Table with live data (agents)" padded={false}>
            <QueryState
              query={agents}
              loadingLabel="Loading agents"
              isEmpty={(d) => d.agents.length === 0}
              empty={<EmptyState title="No agents" hint="Import the raw export to add agents." />}
            >
              {(data) => (
                <Table caption="Agents" columns={['Name', 'Level', 'Region']}>
                  {data.agents.slice(0, 5).map((a) => (
                    <tr key={a.id}>
                      <td className="font-medium">{a.name}</td>
                      <td>
                        <LevelBadge level={a.level} />
                      </td>
                      <td className="text-ink-soft">{a.region}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </QueryState>
          </Card>
        </div>
      </div>
    </>
  );
}
