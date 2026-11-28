const SECONDS_PER_HOUR = 3600;
const GTFS_DATE = /^(\d{4})(\d{2})(\d{2})$/;

/**
 * Start of a GTFS service day as an epoch: "noon minus 12 h" in local time, as the GTFS spec
 * defines it. It differs from local midnight on daylight saving changes.
 * @param {string} date - Service date, YYYYMMDD.
 * @param {string} timeZone - IANA time zone, e.g. "Europe/Madrid".
 * @returns {number} Epoch seconds.
 * @throws {Error} When the date is not YYYYMMDD.
 */
export function serviceDayStart(date: string, timeZone: string): number {
  const { year, month, day } = parseGtfsDate(date);
  // Local noon is never inside a DST transition, so one offset lookup is exact.
  const noonAsUtc = Date.UTC(year, month - 1, day, 12) / 1000;
  const noon = noonAsUtc - utcOffsetSeconds(noonAsUtc, timeZone);
  return noon - 12 * SECONDS_PER_HOUR;
}

/**
 * Local calendar date of an instant, as a GTFS date.
 * @param {number} epochSeconds - Instant.
 * @param {string} timeZone - IANA time zone.
 * @returns {string} YYYYMMDD.
 */
export function localGtfsDate(epochSeconds: number, timeZone: string): string {
  const { year, month, day } = localParts(epochSeconds, timeZone);
  return formatGtfsDate(year, month, day);
}

/** Adds whole days to a GTFS date (YYYYMMDD). */
export function addDays(date: string, days: number): string {
  const { year, month, day } = parseGtfsDate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return formatGtfsDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

function utcOffsetSeconds(epochSeconds: number, timeZone: string): number {
  const { year, month, day, hour, minute, second } = localParts(epochSeconds, timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, second) / 1000 - epochSeconds;
}

type LocalParts = Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;

function localParts(epochSeconds: number, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(epochSeconds * 1000);
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  };
}

function parseGtfsDate(date: string): { year: number; month: number; day: number } {
  const match = GTFS_DATE.exec(date);
  if (!match) {
    throw new Error(`Invalid GTFS date: "${date}"`);
  }
  const [, year = '', month = '', day = ''] = match;
  return { year: Number(year), month: Number(month), day: Number(day) };
}

function formatGtfsDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}
