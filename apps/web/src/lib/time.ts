/** One date format for the whole app (DL-38): "17 Mar 2027, 15:30", with the zone said in words. */
const parts = (zone: string, weekday: boolean) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    ...(weekday ? { weekday: 'short' as const } : {}),
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const UTC = parts('UTC', false);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** An instant as "17 Mar 2027, 15:30 UTC". */
export const formatUtc = (iso: string): string => `${UTC.format(new Date(iso))} UTC`;

/** An instant as "17 Mar 2027", by its UTC date. */
export const formatUtcDay = (iso: string): string => UTC.format(new Date(iso)).split(',')[0] ?? '';

/** An instant in an agent's zone as "Wed 17 Mar 2027, 08:30". */
export const formatInZone = (iso: string, zone: string): string =>
  parts(zone, true).format(new Date(iso)).replace(',', '');

/** Only the clock time in a zone, "08:30". */
export const timeInZone = (iso: string, zone: string): string =>
  formatInZone(iso, zone).split(', ')[1] ?? '';

/**
 * The API's stored local time, "Wed 2027-03-17 08:30 America/Los_Angeles", in the app's format:
 * "Wed 17 Mar 2027, 08:30" and the zone apart.
 */
export function formatLocalStamp(stamp: string): { time: string; zone: string } {
  const [weekday = '', date = '', time = '', zone = ''] = stamp.split(' ');
  const [year = '', month = '', day = ''] = date.split('-');
  return { time: `${weekday} ${day} ${MONTHS[Number(month) - 1] ?? ''} ${year}, ${time}`, zone };
}

/**
 * A time off entry in the agent's zone. Whole local days (DL-27) show their last day, not the
 * midnight after it: "Mon 15 Mar 2027" and "through Fri 19 Mar 2027". Anything else shows its
 * times: "Mon 15 Mar 2027, 09:00" and "until Mon 15 Mar 2027, 12:00".
 */
export function timeOffRange(
  startsAt: string,
  endsAt: string,
  zone: string,
): { from: string; until: string } {
  const from = formatInZone(startsAt, zone);
  const until = formatInZone(endsAt, zone);
  if (!from.endsWith(', 00:00') || !until.endsWith(', 00:00'))
    return { from, until: `until ${until}` };
  const lastDay = formatInZone(new Date(Date.parse(endsAt) - 1).toISOString(), zone);
  return { from: from.slice(0, -7), until: `through ${lastDay.slice(0, -7)}` };
}
