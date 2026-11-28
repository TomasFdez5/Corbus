import type { CalendarDateRow } from './schema.ts';

export type ServicePeriod = {
  /** First service day, YYYY-MM-DD. */
  start: string;
  /** Last service day, YYYY-MM-DD. */
  end: string;
};

/**
 * First and last service day from calendar_dates.txt (only added dates count).
 * This is the real validity of the feed; feed_end_date in feed_info.txt is not.
 * @throws {Error} When there are no added service dates.
 */
export function servicePeriod(calendarDates: readonly CalendarDateRow[]): ServicePeriod {
  // YYYYMMDD sorts chronologically as a string.
  const dates = calendarDates
    .filter((row) => row.exception_type === '1')
    .map((row) => row.date)
    .sort();
  const first = dates[0];
  const last = dates.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error('calendar_dates.txt has no service dates');
  }
  return { start: toIsoDay(first), end: toIsoDay(last) };
}

function toIsoDay(gtfsDate: string): string {
  return `${gtfsDate.slice(0, 4)}-${gtfsDate.slice(4, 6)}-${gtfsDate.slice(6, 8)}`;
}
