import { DateTime } from 'luxon';

/** ClickHouse DateTime64(3, 'UTC') text format. */
export const CH_FORMAT = 'yyyy-MM-dd HH:mm:ss.SSS';

export const toClickHouse = (at: DateTime): string => at.toUTC().toFormat(CH_FORMAT);
export const fromClickHouse = (text: string): DateTime => DateTime.fromSQL(text, { zone: 'utc' });
/** ISO with Z, for API responses. */
export const toIso = (text: string): string => fromClickHouse(text).toISO() ?? text;
