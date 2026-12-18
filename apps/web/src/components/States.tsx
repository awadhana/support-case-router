import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from './Button.js';
import { AlertIcon, InboxIcon } from './icons.js';
import { SkeletonRows } from './Skeleton.js';

/** Nothing to show yet: says so, says what to do next, and offers that action. */
export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  /** What the person can do next. */
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-4 rounded-full bg-canvas p-3 text-ink-faint">
        <InboxIcon />
      </span>
      <p className="text-section font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-ink-soft">{hint}</p>
      {action !== undefined && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** A request failed: the API's own message, announced at once, with a way to try again. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-4 rounded-full bg-danger-soft p-3 text-danger">
        <AlertIcon />
      </span>
      <p className="text-section font-semibold">This could not be loaded</p>
      <p className="mt-1 max-w-md text-ink-soft">{message}</p>
      {onRetry !== undefined && (
        <div className="mt-5">
          <Button onClick={onRetry}>Try again</Button>
        </div>
      )}
    </div>
  );
}

/**
 * Shows the right state for a query, so every screen loads, fails and is empty the same way.
 * `children` only runs with data that is present and not empty.
 */
export function QueryState<T>({
  query,
  isEmpty,
  empty,
  loadingLabel,
  children,
}: {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loadingLabel?: string;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <SkeletonRows label={loadingLabel ?? 'Loading'} />;
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (isEmpty?.(query.data) === true && empty !== undefined) return <>{empty}</>;
  return <>{children(query.data)}</>;
}
