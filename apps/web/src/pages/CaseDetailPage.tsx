import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Badge,
  CriticalityBadge,
  LevelBadge,
  OutcomeBadge,
  SeverityBadge,
} from '../components/Badge.js';
import { Button, ButtonLink } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { PageHeader } from '../components/PageHeader.js';
import { SkeletonRows } from '../components/Skeleton.js';
import { EmptyState, ErrorState } from '../components/States.js';
import { Table } from '../components/Table.js';
import { api, ApiError } from '../lib/api.js';
import { useSkills } from '../lib/skills.js';
import { formatLocalStamp, formatUtc } from '../lib/time.js';
import {
  explainSteps,
  reasonLabel,
  splitCandidates,
  type CandidateDto,
  type DecisionDto,
  type ExplanationDto,
} from '../lib/explanation.js';

/** "replication 4/5, backups 0/5": each required skill with the agent's proficiency. */
const skillsText = (c: CandidateDto, label: (id: string) => string) =>
  Object.entries(c.skillBreakdown)
    .map(([skill, level]) => `${label(skill)} ${String(level)}/5`)
    .join(', ');

/** "Wed 2027-03-17 08:30 America/Los_Angeles" as time, then zone on its own line. */
function LocalTime({ value }: { value: string }) {
  const { time, zone } = formatLocalStamp(value);
  return (
    <>
      <span className="whitespace-nowrap">{time}</span>
      <span className="block text-small text-ink-faint">{zone}</span>
    </>
  );
}

function Candidates({ decision }: { decision: DecisionDto }) {
  const { ranked, excluded } = splitCandidates(decision);
  const [open, setOpen] = useState(false);
  const { label } = useSkills();
  return (
    <Card title={`Agents considered (${String(ranked.length + excluded.length)})`} padded={false}>
      {ranked.length === 0 ? (
        <p className="px-6 py-5 text-ink-soft">No agent was eligible when the case arrived.</p>
      ) : (
        <Table
          caption="Eligible agents, by rank"
          columns={['Rank', 'Agent', 'Skill match', 'Assigned, last 7 days', 'Local time']}
        >
          {ranked.map((c) => (
            <tr key={c.agentId} className={c.won ? 'bg-ok-soft/50' : undefined}>
              <td>{c.rank}</td>
              <td>
                <span className="font-medium">{c.agentName}</span>{' '}
                {c.won && <Badge tone="ok">Winner</Badge>}{' '}
                {c.stage === 'L3_FALLBACK' && <Badge tone="info">L3 fallback</Badge>}
              </td>
              <td>
                {c.scorePercent}% {c.noSkillMatch && <Badge tone="warn">No skill match</Badge>}
                <span className="block text-small text-ink-faint">{skillsText(c, label)}</span>
              </td>
              <td>{c.assignments7d}</td>
              <td>
                <LocalTime value={c.localTime} />
              </td>
            </tr>
          ))}
        </Table>
      )}
      {excluded.length > 0 && (
        <div className="border-t border-line">
          <div className="px-6 py-3">
            <Button
              variant="quiet"
              aria-expanded={open}
              aria-controls="excluded-agents"
              onClick={() => {
                setOpen(!open);
              }}
            >
              {open ? 'Hide' : 'Show'} excluded agents ({excluded.length})
            </Button>
          </div>
          <div id="excluded-agents" hidden={!open}>
            <Table
              caption="Excluded agents and why"
              columns={['Agent', 'Left out because', 'Local time']}
            >
              {excluded.map((c) => (
                <tr key={c.agentId}>
                  <td className="font-medium">{c.agentName}</td>
                  <td>
                    <span className="flex flex-wrap gap-1.5">
                      {c.exclusionReasons.map((code) => (
                        <Badge key={code}>{reasonLabel(code)}</Badge>
                      ))}
                    </span>
                  </td>
                  <td>
                    <LocalTime value={c.localTime} />
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        </div>
      )}
    </Card>
  );
}

function Decision({ decision }: { decision: DecisionDto }) {
  return (
    <>
      <Card title="How the decision was made">
        <ol className="space-y-4">
          {explainSteps(decision).map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-small font-semibold text-accent-strong"
              >
                {i + 1}
              </span>
              <p>
                <span className="font-semibold">{step.title}.</span>{' '}
                <span className="text-ink-soft">{step.text}</span>
              </p>
            </li>
          ))}
        </ol>
      </Card>
      <Candidates decision={decision} />
      <Card title="Notifications">
        {decision.notifications.length === 0 ? (
          <p className="text-ink-soft">
            None. Only Sev-1 and Sev-2 assignments and escalations send one.
          </p>
        ) : (
          <ul className="space-y-2">
            {decision.notifications.map((n) => (
              <li key={n.channel + (n.agentId ?? '')} className="flex flex-wrap items-center gap-2">
                {n.channel === 'AGENT_WEBHOOK'
                  ? `Webhook to ${decision.winner?.name ?? 'the agent'}`
                  : 'Message to the escalation channel'}
                {n.urgent && <Badge tone="danger">Urgent</Badge>}
                {n.status === 'MOCKED' && <Badge>Mock, nothing was sent</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/** #42: why a case went where it did, with the answer first. */
export function CaseDetailPage() {
  const { id = '' } = useParams();
  const { label } = useSkills();
  const query = useQuery({
    queryKey: ['explanation', id],
    queryFn: () => api.get<ExplanationDto>(`/api/cases/${encodeURIComponent(id)}/explanation`),
  });

  if (query.isPending) {
    return (
      <>
        <PageHeader title={`Case ${id}`} lead="Why this case went where it did." />
        <Card padded={false}>
          <SkeletonRows rows={5} label="Loading the explanation" />
        </Card>
      </>
    );
  }
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <>
        <PageHeader title={`Case ${id}`} lead="Why this case went where it did." />
        <Card padded={false}>
          {missing ? (
            <EmptyState
              title="There is no case with this id"
              hint="The link may be mistyped. The case queue lists every case."
              action={
                <ButtonLink to="/cases" variant="primary">
                  Go to Cases
                </ButtonLink>
              }
            />
          ) : (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          )}
        </Card>
      </>
    );
  }

  const { case: kase, decisions } = query.data;
  const latest = decisions[0];
  return (
    <>
      <PageHeader
        title={`Case ${kase.id}`}
        lead={kase.title}
        action={
          <ButtonLink to="/cases" variant="secondary">
            Back to Cases
          </ButtonLink>
        }
      />
      <div className="space-y-6">
        <section
          aria-label="Answer"
          className={`rounded-card border p-6 shadow-card ${
            kase.status === 'ASSIGNED'
              ? 'border-ok/30 bg-ok-soft'
              : kase.status === 'ESCALATED'
                ? 'border-danger/30 bg-danger-soft'
                : 'border-warn/30 bg-warn-soft'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <OutcomeBadge outcome={kase.status} />
            <SeverityBadge severity={kase.severity} />
            <CriticalityBadge criticality={kase.account.criticality} />
            {latest !== undefined && <LevelBadge level={latest.targetLevel} />}
          </div>
          <p className="mt-3 text-section font-semibold">
            {kase.summary ??
              'This case has no routing decision yet. It is routed at the next API start.'}
          </p>
          <p className="mt-2 text-small text-ink-soft">
            {kase.account.name ?? 'Deleted account'} · received {formatUtc(kase.receivedAt)} · needs{' '}
            {kase.requiredSkills.map(label).join(', ')}
          </p>
        </section>
        {latest !== undefined && <Decision decision={latest} />}
        {decisions.length > 1 && (
          <Card title="Earlier decisions">
            <ul className="space-y-2 text-ink-soft">
              {decisions.slice(1).map((d) => (
                <li key={d.id}>
                  {formatUtc(d.decidedAt)}: {d.summary}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
