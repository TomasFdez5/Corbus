// How fresh the live data is, for the status pill and the notices.

/** The GPS feed counts as live while its newest reading is this recent. */
const GPS_FRESH_SECONDS = 300;
/** Older than this, GPS readings no longer count as live and the schedule is shown instead. */
const GPS_STALE_SECONDS = 120;

/** Where the numbers come from: GPS, the schedule (no recent GPS or no feed), or the last data. */
export type DataStatus =
  { kind: 'live' } | { kind: 'schedule' } | { kind: 'offline'; since: number | null };

/** The vehicles feed as the app keeps it. */
export type LiveFeed = {
  data: { live: boolean; vehicles: readonly { timestamp: number }[] } | null;
  /** The last request failed; data, if any, is the last one received. */
  failed: boolean;
  /** Epoch seconds of the last successful response. */
  receivedAt: number | null;
};

/** Whether buses can be placed by GPS: the feed is live and its newest reading is recent. */
export function hasGps(data: LiveFeed['data'], now: number): boolean {
  return (
    data !== null &&
    data.live &&
    data.vehicles.length > 0 &&
    now - newestReading(data.vehicles) < GPS_FRESH_SECONDS
  );
}

/** The data status, or null while the first response is on its way. */
export function dataStatus(feed: LiveFeed, online: boolean, now: number): DataStatus | null {
  if (!online || (feed.failed && feed.data !== null)) {
    return { kind: 'offline', since: feed.receivedAt };
  }
  if (feed.data === null) return feed.failed ? { kind: 'schedule' } : null;
  if (!hasGps(feed.data, now)) return { kind: 'schedule' };
  return now - newestReading(feed.data.vehicles) > GPS_STALE_SECONDS
    ? { kind: 'schedule' }
    : { kind: 'live' };
}

function newestReading(vehicles: readonly { timestamp: number }[]): number {
  return vehicles.reduce((max, vehicle) => Math.max(max, vehicle.timestamp), 0);
}

/** Past this many seconds without a successful update, the data counts as out of date. */
export const SYNC_STALE_SECONDS = 30;

/**
 * How long the data has gone without updating, once that is too long; null while it is fresh.
 * Before the first update it counts from when the app opened.
 * @param {number | null} receivedAt - Epoch seconds of the last successful update.
 * @param {number} openedAt - Epoch seconds when the app opened.
 * @param {number} now - Epoch seconds now.
 * @returns {number | null} Seconds without updating, or null.
 */
export function staleSeconds(
  receivedAt: number | null,
  openedAt: number,
  now: number,
): number | null {
  const age = now - (receivedAt ?? openedAt);
  return age > SYNC_STALE_SECONDS ? age : null;
}
