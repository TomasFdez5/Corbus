// Where each bus is, in meters along its trip's path: from the schedule, or from GPS readings
// projected on the path and moved forward between readings so the bus glides instead of jumping.
import type { NetworkPath, Trip } from './network.ts';

/** Fastest and slowest believable speeds when moving a bus between readings (m/s). */
export const MIN_SPEED = 3;
export const MAX_SPEED = 12;
/** A reading is moved forward for at most this long; after that the bus waits for a new one. */
export const MAX_EXTRAPOLATION_SECONDS = 90;
/** The shown position jumps instead of gliding when it is this far from where it should be. */
export const SNAP_METERS = 300;
/** Seconds it takes the shown position to close most of the gap to the target. */
const SMOOTHING_SECONDS = 1;
// Measured speed only counts above walking pace: GPS noise looks like slow movement.
const MEASURED_SPEED_THRESHOLD = 1.5;
// Shorter gaps between readings give noisy speeds.
const MIN_READING_GAP_SECONDS = 4;
// A reading this far behind the last one is GPS noise, not the bus going back.
const MAX_BACKWARDS_METERS = 40;
// A stop counts as reached once the bus is this close to it.
const STOP_REACHED_METERS = 8;

/**
 * Meters along the path where the schedule puts the trip at a service-day time; null before its
 * first stop time or after its last.
 */
export function scheduledDistance(
  trip: Pick<Trip, 'times'>,
  path: Pick<NetworkPath, 'stopDistances'>,
  serviceSeconds: number,
): number | null {
  const { times } = trip;
  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined) return null;
  if (serviceSeconds < first || serviceSeconds > last) return null;
  for (let index = 0; index < times.length - 1; index++) {
    const from = times[index] ?? 0;
    const to = times[index + 1] ?? 0;
    if (serviceSeconds > to) continue;
    const start = path.stopDistances[index] ?? 0;
    const end = path.stopDistances[index + 1] ?? start;
    const t = to === from ? 1 : (serviceSeconds - from) / (to - from);
    return start + t * (end - start);
  }
  return path.stopDistances.at(-1) ?? 0;
}

/** Service-day time at which the schedule puts the trip at a distance along its path. */
export function scheduledTimeAt(
  trip: Pick<Trip, 'times'>,
  path: Pick<NetworkPath, 'stopDistances'>,
  distance: number,
): number {
  const { stopDistances } = path;
  const { times } = trip;
  if (distance <= (stopDistances[0] ?? 0)) return times[0] ?? 0;
  for (let index = 0; index < stopDistances.length - 1; index++) {
    const from = stopDistances[index] ?? 0;
    const to = stopDistances[index + 1] ?? from;
    if (distance > to) continue;
    const startTime = times[index] ?? 0;
    const endTime = times[index + 1] ?? startTime;
    const t = to === from ? 1 : (distance - from) / (to - from);
    return startTime + t * (endTime - startTime);
  }
  return times.at(-1) ?? 0;
}

/** Index of the first stop the bus has not reached yet; null once at the last one. */
export function nextStopIndex(
  path: Pick<NetworkPath, 'stopDistances'>,
  distance: number,
): number | null {
  const index = path.stopDistances.findIndex((stop) => stop > distance + STOP_REACHED_METERS);
  return index < 0 ? null : index;
}

/** Scheduled speed (m/s) of the stretch the bus is on, used until its readings give a real one. */
export function scheduledSpeed(
  trip: Pick<Trip, 'times'>,
  path: Pick<NetworkPath, 'stopDistances'>,
  distance: number,
): number {
  const next = nextStopIndex(path, distance) ?? path.stopDistances.length - 1;
  const previous = Math.max(0, next - 1);
  const meters = (path.stopDistances[next] ?? 0) - (path.stopDistances[previous] ?? 0);
  const seconds = (trip.times[next] ?? 0) - (trip.times[previous] ?? 0);
  return seconds > 0 && meters > 0 ? meters / seconds : MIN_SPEED;
}

/** What the app remembers of one bus between frames. */
export type Tracker = {
  tripId: string;
  /** Epoch seconds and distance of the latest reading. */
  readingTime: number;
  readingDistance: number;
  /** Smoothed measured speed (m/s); null until two readings allow measuring it. */
  measuredSpeed: number | null;
  /** Distance currently drawn. */
  shown: number;
  /** Epoch seconds of the last frame. */
  shownAt: number;
};

/**
 * Folds a new GPS reading (already projected on the path) into the bus's tracker. A new trip
 * starts a fresh tracker; the same reading twice changes nothing.
 */
export function applyReading(
  tracker: Tracker | undefined,
  reading: { tripId: string; time: number; distance: number },
): Tracker {
  if (tracker?.tripId !== reading.tripId) {
    return {
      tripId: reading.tripId,
      readingTime: reading.time,
      readingDistance: reading.distance,
      measuredSpeed: null,
      shown: reading.distance,
      shownAt: reading.time,
    };
  }
  if (reading.time <= tracker.readingTime) return tracker;
  const gap = reading.time - tracker.readingTime;
  const moved = reading.distance - tracker.readingDistance;
  let { measuredSpeed } = tracker;
  if (gap >= MIN_READING_GAP_SECONDS && moved >= -MAX_BACKWARDS_METERS) {
    const speed = Math.max(0, moved) / gap;
    measuredSpeed = measuredSpeed === null ? speed : (measuredSpeed + speed) / 2;
  }
  return {
    ...tracker,
    readingTime: reading.time,
    readingDistance: reading.distance,
    measuredSpeed,
  };
}

/**
 * Moves the shown distance towards where the bus should be now: its last reading moved forward at
 * its speed, without passing the next stop after the reading (the bus may be waiting there) nor
 * the end of the path.
 * @param {number} fallbackSpeed - Scheduled speed, used while the measured one is unknown or slow.
 * @param {number} limit - Distance the bus cannot pass before a new reading.
 */
export function advance(
  tracker: Tracker,
  now: number,
  fallbackSpeed: number,
  limit: number,
): Tracker {
  const speed = Math.min(
    MAX_SPEED,
    Math.max(
      MIN_SPEED,
      tracker.measuredSpeed !== null && tracker.measuredSpeed > MEASURED_SPEED_THRESHOLD
        ? tracker.measuredSpeed
        : fallbackSpeed,
    ),
  );
  const age = Math.min(MAX_EXTRAPOLATION_SECONDS, Math.max(0, now - tracker.readingTime));
  const target = Math.min(limit, tracker.readingDistance + speed * age);
  const elapsed = Math.max(0, now - tracker.shownAt);
  const shown =
    Math.abs(target - tracker.shown) > SNAP_METERS
      ? target
      : tracker.shown + (target - tracker.shown) * (1 - Math.exp(-elapsed / SMOOTHING_SECONDS));
  return { ...tracker, shown, shownAt: now };
}

/** Distance the bus cannot pass before a new reading: the next stop after it, or the path end. */
export function readingLimit(
  path: Pick<NetworkPath, 'stopDistances'>,
  readingDistance: number,
): number {
  const next = nextStopIndex(path, readingDistance);
  return next === null
    ? (path.stopDistances.at(-1) ?? readingDistance)
    : (path.stopDistances[next] ?? readingDistance);
}

export type ServiceDay = { date: string; start: number };

/**
 * Service day a trip running now belongs to: the latest of the candidate days whose schedule
 * places the trip closest to now. Trips run on several dates, and after midnight yesterday's
 * late trips are still on the road.
 * @param {readonly ServiceDay[]} days - Days whose schedule contains the trip.
 */
export function tripServiceDay<T extends ServiceDay>(
  trip: Pick<Trip, 'times'>,
  days: readonly T[],
  now: number,
): T | undefined {
  const distance = (day: ServiceDay): number => {
    const time = now - day.start;
    const first = trip.times[0] ?? 0;
    const last = trip.times.at(-1) ?? first;
    return time < first ? first - time : time > last ? time - last : 0;
  };
  return [...days].sort((a, b) => distance(a) - distance(b) || b.start - a.start)[0];
}
