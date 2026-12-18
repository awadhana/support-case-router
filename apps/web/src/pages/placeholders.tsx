import { ButtonLink } from '../components/Button.js';
import { Card } from '../components/Card.js';
import { PageHeader } from '../components/PageHeader.js';
import { EmptyState } from '../components/States.js';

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
