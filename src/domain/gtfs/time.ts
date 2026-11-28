const GTFS_TIME = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/;

/**
 * Converts a GTFS time ("H:MM:SS" or "HH:MM:SS") into seconds since the start of the service day.
 * Hours may be 24 or more for trips that run past midnight.
 * @param {string} value - GTFS time, e.g. "25:10:00".
 * @returns {number} Seconds since the start of the service day.
 * @throws {Error} When the format is invalid.
 */
export function parseGtfsTime(value: string): number {
  const match = GTFS_TIME.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid GTFS time: "${value}"`);
  }
  const [, hours = '', minutes = '', seconds = ''] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}
