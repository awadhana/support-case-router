import { ButtonLink } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { PageHeader } from '../components/PageHeader.js';
import { EmptyState } from '../components/States.js';

/** Each screen is a titled frame until its own task builds it (#39 to #43). */
function Placeholder({ title, lead, hint }: { title: string; lead: string; hint: string }) {
  return (
    <>
      <PageHeader title={title} lead={lead} />
      <Card>
        <EmptyState
          title="This screen is not built yet"
          hint={hint}
          action={
            <ButtonLink to="/components" variant="quiet">
              See the shared components
            </ButtonLink>
          }
        />
      </Card>
    </>
  );
}

export const CasesPage = () => (
  <>
    <PageHeader title="Cases" lead="Who has each case, and why." />
    <Card>
      <EmptyState
        title="This screen is not built yet"
        hint="The case queue comes with task #41. It will list every case with its owner and outcome."
        action={
          <ButtonLink to="/components" variant="quiet">
            See the shared components
          </ButtonLink>
        }
      />
    </Card>
  </>
);

export const NewCasePage = () => (
  <Placeholder
    title="New case"
    lead="Create a case and see at once where it went."
    hint="The form comes with task #41."
  />
);
export const CaseDetailPage = () => (
  <Placeholder
    title="Routing explanation"
    lead="Why this case went where it did, readable in 30 seconds."
    hint="The explanation comes with task #42."
  />
);
export const AgentsPage = () => (
  <Placeholder
    title="Agents"
    lead="Everyone who can take cases, with level, region and skills."
    hint="The agent directory comes with task #39."
  />
);
export const AvailabilityPage = () => (
  <Placeholder
    title="Availability"
    lead="Who is working right now, and who is next."
    hint="The availability screen comes with task #40."
  />
);
export const ManagerPage = () => (
  <Placeholder
    title="Manager view"
    lead="How the load is spread, and why agents were left out."
    hint="The manager view comes with task #43."
  />
);
export const NotFoundPage = () => (
  <>
    <PageHeader title="Page not found" lead="There is nothing at this address." />
    <Card>
      <EmptyState
        title="Nothing here"
        hint="The link may be old. The case queue is the best place to start."
        action={
          <ButtonLink to="/cases" variant="primary">
            Go to Cases
          </ButtonLink>
        }
      />
    </Card>
  </>
);
