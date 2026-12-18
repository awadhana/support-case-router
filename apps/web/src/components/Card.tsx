import type { ReactNode } from 'react';

/** The soft white surface every block of content sits on. */
export function Card({
  title,
  action,
  children,
  padded = true,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  /** False for a table that should reach the card's edges. */
  padded?: boolean;
}) {
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      {title !== undefined && (
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
          <h2 className="text-section font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={padded ? 'p-6' : ''}>{children}</div>
    </section>
  );
}
