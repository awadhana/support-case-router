import type { ReactNode } from 'react';

/** One table style for every list: a caption for screen readers, quiet header, roomy rows. */
export function Table({
  caption,
  columns,
  children,
}: {
  caption: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-small text-ink-faint">
            {columns.map((c) => (
              <th key={c} scope="col" className="px-2.5 py-3 font-medium first:pl-6 last:pr-6">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-2.5 [&_td]:py-3.5 [&_td:first-child]:pl-6 [&_td:last-child]:pr-6">
          {children}
        </tbody>
      </table>
    </div>
  );
}
