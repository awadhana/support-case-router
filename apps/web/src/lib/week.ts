const DAY = 24 * 60 * 60 * 1000;

/** The week the brief's scenarios S1 to S5 happen in. */
export const SCENARIO_WEEK = '2027-03-15';

/** The Monday (UTC) of the week an instant falls in, as "YYYY-MM-DD". */
export function weekOf(iso: string): string {
  const at = new Date(iso);
  const sinceMonday = (at.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) - sinceMonday * DAY,
  )
    .toISOString()
    .slice(0, 10);
}

/** A date "YYYY-MM-DD" moved by whole days. */
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** A week parameter from the URL, or the scenario week when it is missing or not a date. */
export const weekFromUrl = (value: string | null): string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? weekOf(`${value}T00:00:00Z`)
    : SCENARIO_WEEK;

/**
 * Where a time span sits on a track that runs from `from` to `to`, in percent, cut to the track.
 * Undefined when the span is outside it.
 */
export function place(
  start: string,
  end: string,
  from: string,
  to: string,
): { left: number; width: number } | undefined {
  const a = Date.parse(from);
  const span = Date.parse(to) - a;
  const left = Math.max(0, (Date.parse(start) - a) / span);
  const right = Math.min(1, (Date.parse(end) - a) / span);
  return right <= left ? undefined : { left: left * 100, width: (right - left) * 100 };
}

const isDate = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/**
 * The manager view's date range from the URL: first and last day (UTC), both included.
 * Anything missing, malformed or reversed gives the scenario week.
 */
export function rangeFromUrl(params: URLSearchParams): { first: string; last: string } {
  const first = params.get('from');
  const last = params.get('to');
  return isDate(first) && isDate(last) && first <= last
    ? { first, last }
    : { first: SCENARIO_WEEK, last: addDays(SCENARIO_WEEK, 6) };
}
