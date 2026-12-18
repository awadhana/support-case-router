import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { toHealthView } from '../health.js';
import { ButtonLink } from './Button.js';
import { ChartIcon, ClockIcon, InboxIcon, PlusIcon, UsersIcon } from './icons.js';

const NAV: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/cases', label: 'Cases', icon: <InboxIcon /> },
  { to: '/agents', label: 'Agents', icon: <UsersIcon /> },
  { to: '/availability', label: 'Availability', icon: <ClockIcon /> },
  { to: '/manager', label: 'Manager view', icon: <ChartIcon /> },
];

/** API and ClickHouse status, as words with a dot, checked every 30 seconds. */
function SystemStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      try {
        const res = await fetch('/api/health');
        return toHealthView(res.status, await res.json().catch(() => undefined));
      } catch {
        return toHealthView(null, undefined);
      }
    },
    refetchInterval: 30_000,
  });
  const row = (name: string, state: 'ok' | 'down' | undefined) => (
    <li className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${state === 'ok' ? 'bg-ok' : state === 'down' ? 'bg-danger' : 'bg-line'}`}
      />
      {name} {state === undefined ? 'checking…' : state === 'ok' ? 'up' : 'down'}
    </li>
  );
  return (
    <ul
      aria-label="System status"
      aria-live="polite"
      className="space-y-1 text-small text-ink-faint"
    >
      {row('API', health.data?.api)}
      {row('ClickHouse', health.data?.clickhouse)}
    </ul>
  );
}

/** The frame of every screen: a left sidebar with the navigation, and the page next to it. */
export function Layout() {
  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-card"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-line bg-surface px-4 py-6">
        <p className="px-2 text-section font-semibold tracking-tight">Central Support</p>
        <p className="px-2 text-small text-ink-faint">Case routing</p>
        <ButtonLink to="/cases/new" variant="primary" className="mt-6 w-full">
          <PlusIcon />
          New case
        </ButtonLink>
        <nav aria-label="Main" className="mt-6 flex-1">
          <ul className="space-y-1">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg border-l-4 px-3 py-2 font-medium transition-colors ${
                      isActive
                        ? 'border-accent bg-accent-soft text-accent-strong'
                        : 'border-transparent text-ink-soft hover:bg-canvas hover:text-ink'
                    }`
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="px-2">
          <SystemStatus />
        </div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-10 py-10 focus:outline-none">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
