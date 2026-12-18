import { useEffect, type ReactNode } from 'react';

/** The one h1 of a page, a line saying what the page answers, and its main action. */
export function PageHeader({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · Central Support System`;
  }, [title]);
  return (
    <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-title font-semibold tracking-tight">{title}</h1>
        {lead !== undefined && <p className="mt-1 max-w-2xl text-ink-soft">{lead}</p>}
      </div>
      {action}
    </header>
  );
}
