import type { Schedule, ScheduledTrip } from './gtfs/schema.ts';
import { addDays, localGtfsDate, serviceDayStart } from './serviceTime.ts';
import type { Occupancy, VehiclePosition } from './vehicles.ts';

/** Arrivals from this long ago are still shown, so a bus at the stop does not vanish early. */
export const ARRIVALS_WINDOW_PAST_SECONDS = 30;
export const ARRIVALS_WINDOW_AHEAD_SECONDS = 60 * 60;
export const MAX_ARRIVALS = 10;
/** Predictions this early are bogus (e.g. a bus assigned to its next trip): the trip falls back to its schedule. */
export const MAX_EARLY_SECONDS = 10 * 60;

export type StopTimeUpdate = {
  stopSequence: number;
  /** Predicted arrival (or departure) epoch seconds; null when the feed gives no time. */
  time: number | null;
  /** The bus will not stop here (e.g. a detour). */
  skipped: boolean;
};

/** Domain view of a GTFS-RT trip update. */
export type TripUpdate = {
  tripId: string;
  /** Service date (YYYYMMDD) of the trip, when the feed provides it. */
  startDate: string | null;
  /** Sorted by stopSequence. */
  stopTimeUpdates: StopTimeUpdate[];
};

export type Arrival = {
  tripId: string;
  routeId: string;
  headsign: string;
  /** Epoch seconds. */
  arrivalTime: number;
  /** unconfirmed: the trip should already be running but no bus reports it. */
  source: 'live' | 'scheduled' | 'unconfirmed';
  /** Predicted minus scheduled time; null for scheduled arrivals. */
  delaySeconds: number | null;
  occupancy: Occupancy | null;
};

export type StopArrivalsInput = {
  stopId: string;
  /** Epoch seconds. */
  now: number;
  schedule: Schedule;
  /** null when the tripupdate feed is unavailable: nothing is live nor unconfirmed then. */
  tripUpdates: readonly TripUpdate[] | null;
  /** null when the vehicle feed is unavailable: nothing is marked unconfirmed then. */
  vehicles: readonly VehiclePosition[] | null;
  timeZone: string;
};

type ServiceDay = { date: string; start: number };

type Estimate =
  { kind: 'live'; time: number; delay: number } | { kind: 'scheduled' } | { kind: 'hidden' };

/**
 * Next arrivals at a stop: live predictions where the feed has them, the schedule otherwise.
 * Scheduled trips that should have left their first stop and have no bus are unconfirmed.
 * Considers yesterday's, today's and tomorrow's service days so trips past 24:00 and early
 * trips after midnight fall inside the window.
 * @returns {Arrival[]} Sorted by arrival time, at most MAX_ARRIVALS.
 */
export function getStopArrivals({
  stopId,
  now,
  schedule,
  tripUpdates,
  vehicles,
  timeZone,
}: StopArrivalsInput): Arrival[] {
  const today = localGtfsDate(now, timeZone);
  const days: ServiceDay[] = [-1, 0, 1].map((offset) => {
    const date = addDays(today, offset);
    return { date, start: serviceDayStart(date, timeZone) };
  });
  const servicesByDay = new Map(
    days.map((day) => [
      day.date,
      new Set(
        Object.entries(schedule.services)
          .filter(([, dates]) => dates.includes(day.date))
          .map(([serviceId]) => serviceId),
      ),
    ]),
  );
  const positionsBySequence = schedule.stopSequences.map((stopIds) =>
    boardingPositions(stopIds, stopId),
  );
  const updates = new Map((tripUpdates ?? []).map((update) => [update.tripId, update]));
  const vehiclesByTrip = vehicles && new Map(vehicles.map((vehicle) => [vehicle.tripId, vehicle]));
  const from = now - ARRIVALS_WINDOW_PAST_SECONDS;
  const to = now + ARRIVALS_WINDOW_AHEAD_SECONDS;

  const arrivals: Arrival[] = [];
  for (const [tripId, trip] of Object.entries(schedule.trips)) {
    const positions = positionsBySequence[trip.sequence] ?? [];
    if (positions.length === 0) continue;
    const runningDays = days.filter((day) => servicesByDay.get(day.date)?.has(trip.serviceId));
    if (runningDays.length === 0) continue;

    const update = updates.get(tripId);
    const updateDay = update && resolveUpdateDay(update, trip, runningDays);
    const usableUpdate =
      update && updateDay && !isTooEarly(update, trip, updateDay.start) ? update : undefined;

    const vehicle = vehiclesByTrip?.get(tripId);
    for (const day of runningDays) {
      const departed = day.start + (trip.times[0] ?? 0) <= now;
      // Without predictions, trips whose bus is late on its previous trip would look unconfirmed.
      const unconfirmed = tripUpdates !== null && vehiclesByTrip !== null && !vehicle && departed;
      for (const position of positions) {
        const scheduled = day.start + (trip.times[position] ?? 0);
        const estimate =
          usableUpdate && day === updateDay
            ? estimateArrival(usableUpdate, trip, day.start, position + 1)
            : { kind: 'scheduled' as const };
        if (estimate.kind === 'hidden') continue;

        const live = estimate.kind === 'live';
        const arrivalTime = live ? estimate.time : scheduled;
        if (arrivalTime < from || arrivalTime > to) continue;
        arrivals.push({
          tripId,
          routeId: trip.routeId,
          headsign: trip.headsign,
          arrivalTime,
          source: live ? 'live' : unconfirmed ? 'unconfirmed' : 'scheduled',
          delaySeconds: live ? estimate.delay : null,
          occupancy: vehicle?.occupancy ?? null,
        });
      }
    }
  }

  return arrivals
    .sort((a, b) => a.arrivalTime - b.arrivalTime || compareStrings(a.tripId, b.tripId))
    .slice(0, MAX_ARRIVALS);
}

/** Indexes where riders can board at the stop: every visit except the trip's last stop. */
function boardingPositions(stopIds: readonly string[], stopId: string): number[] {
  const positions: number[] = [];
  for (let index = 0; index < stopIds.length - 1; index++) {
    if (stopIds[index] === stopId) positions.push(index);
  }
  return positions;
}

function scheduledAt(trip: ScheduledTrip, dayStart: number, stopSequence: number): number | null {
  const time = trip.times[stopSequence - 1];
  return time === undefined ? null : dayStart + time;
}

/** Service day the update refers to: its start date, or the day whose schedule fits it best. */
function resolveUpdateDay(
  update: TripUpdate,
  trip: ScheduledTrip,
  days: readonly ServiceDay[],
): ServiceDay | undefined {
  if (update.startDate !== null) {
    return days.find((day) => day.date === update.startDate);
  }
  for (const { stopSequence, time } of update.stopTimeUpdates) {
    const offset = trip.times[stopSequence - 1];
    if (time === null || offset === undefined) continue;
    const distance = (day: ServiceDay): number => Math.abs(time - (day.start + offset));
    return [...days].sort((a, b) => distance(a) - distance(b))[0];
  }
  return undefined;
}

function isTooEarly(update: TripUpdate, trip: ScheduledTrip, dayStart: number): boolean {
  return update.stopTimeUpdates.some((stopTime) => {
    const scheduled = scheduledAt(trip, dayStart, stopTime.stopSequence);
    return (
      !stopTime.skipped &&
      stopTime.time !== null &&
      scheduled !== null &&
      stopTime.time - scheduled < -MAX_EARLY_SECONDS
    );
  });
}

/**
 * Applies the GTFS-RT rules for one stop of a trip with an update: an exact prediction wins;
 * otherwise the delay of the closest earlier timed stop propagates. Stops before the first
 * listed one have been passed, and skipped stops are not served.
 */
function estimateArrival(
  update: TripUpdate,
  trip: ScheduledTrip,
  dayStart: number,
  stopSequence: number,
): Estimate {
  const scheduled = scheduledAt(trip, dayStart, stopSequence);
  // Sequences outside the static trip mean the feeds disagree; they are ignored.
  const listed = update.stopTimeUpdates.filter(
    (stopTime) => scheduledAt(trip, dayStart, stopTime.stopSequence) !== null,
  );
  const first = listed[0];
  if (scheduled === null || !first) return { kind: 'scheduled' };
  if (stopSequence < first.stopSequence) return { kind: 'hidden' };

  const exact = listed.find((stopTime) => stopTime.stopSequence === stopSequence);
  if (exact?.skipped) return { kind: 'hidden' };
  if (exact && exact.time !== null) {
    return { kind: 'live', time: exact.time, delay: exact.time - scheduled };
  }

  for (let index = listed.length - 1; index >= 0; index--) {
    const previous = listed[index];
    if (!previous || previous.stopSequence >= stopSequence) continue;
    const previousScheduled = scheduledAt(trip, dayStart, previous.stopSequence);
    if (previous.skipped || previous.time === null || previousScheduled === null) continue;
    const delay = previous.time - previousScheduled;
    return { kind: 'live', time: scheduled + delay, delay };
  }
  return { kind: 'scheduled' };
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
