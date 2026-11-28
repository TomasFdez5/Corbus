import type { CalendarDateRow, Schedule, ScheduledTrip, StopTimeRow, TripRow } from './schema.ts';
import { parseGtfsTime } from './time.ts';

/**
 * Builds the server-side schedule index from the raw GTFS rows.
 * Keys and sequences are sorted so the output is deterministic.
 * @throws {Error} When a trip's stop_sequence is not contiguous from 1, when arrival and
 * departure times differ, or when a stop time references an unknown trip.
 */
export function buildSchedule(
  trips: readonly TripRow[],
  stopTimes: readonly StopTimeRow[],
  calendarDates: readonly CalendarDateRow[],
): Schedule {
  const stopTimesByTrip = new Map<string, StopTimeRow[]>();
  const tripIds = new Set(trips.map((trip) => trip.trip_id));
  for (const stopTime of stopTimes) {
    if (!tripIds.has(stopTime.trip_id)) {
      throw new Error(`stop_times.txt references unknown trip ${stopTime.trip_id}`);
    }
    // The index stores a single time per stop, so both must match.
    if (stopTime.arrival_time !== stopTime.departure_time) {
      throw new Error(
        `Trip ${stopTime.trip_id} stop_sequence ${String(stopTime.stop_sequence)}: arrival and departure differ`,
      );
    }
    const list = stopTimesByTrip.get(stopTime.trip_id) ?? [];
    list.push(stopTime);
    stopTimesByTrip.set(stopTime.trip_id, list);
  }

  const tripStops = new Map<string, { stopIds: string[]; times: number[] }>();
  for (const [tripId, list] of stopTimesByTrip) {
    list.sort((a, b) => a.stop_sequence - b.stop_sequence);
    // GTFS-RT updates only carry stop_sequence, which the index resolves by position.
    list.forEach((stopTime, index) => {
      if (stopTime.stop_sequence !== index + 1) {
        throw new Error(`Trip ${tripId}: stop_sequence is not contiguous from 1`);
      }
    });
    tripStops.set(tripId, {
      stopIds: list.map((stopTime) => stopTime.stop_id),
      times: list.map((stopTime) => parseGtfsTime(stopTime.arrival_time)),
    });
  }

  const sequenceKeys = [
    ...new Set([...tripStops.values()].map(({ stopIds }) => sequenceKey(stopIds))),
  ].sort(compareStrings);
  const sequenceIndex = new Map(sequenceKeys.map((key, index) => [key, index]));

  const scheduledTrips: Record<string, ScheduledTrip> = {};
  for (const trip of [...trips].sort((a, b) => compareStrings(a.trip_id, b.trip_id))) {
    const stops = tripStops.get(trip.trip_id);
    // Trips without stop times cannot produce arrivals.
    if (!stops) continue;
    scheduledTrips[trip.trip_id] = {
      routeId: trip.route_id,
      serviceId: trip.service_id,
      directionId: trip.direction_id,
      headsign: trip.trip_headsign.trim(),
      sequence: sequenceIndex.get(sequenceKey(stops.stopIds)) ?? -1,
      // An empty shape_id means no shape, like a missing one.
      shapeId: trip.shape_id === undefined || trip.shape_id === '' ? null : trip.shape_id,
      times: stops.times,
    };
  }

  const datesByService = new Map<string, Set<string>>();
  for (const row of calendarDates) {
    if (row.exception_type !== '1') continue;
    const dates = datesByService.get(row.service_id) ?? new Set<string>();
    dates.add(row.date);
    datesByService.set(row.service_id, dates);
  }
  const services: Record<string, string[]> = {};
  for (const serviceId of [...datesByService.keys()].sort(compareStrings)) {
    services[serviceId] = [...(datesByService.get(serviceId) ?? [])].sort(compareStrings);
  }
  // Trips whose service has no dates never run, but must still point to a known service.
  for (const trip of Object.values(scheduledTrips)) {
    services[trip.serviceId] ??= [];
  }

  return {
    services: sortKeys(services),
    stopSequences: sequenceKeys.map((key) => key.split('\u0000')),
    trips: scheduledTrips,
  };
}

/** One record per line, like the other generated files, so weekly diffs stay readable. */
export function serializeSchedule(schedule: Schedule): string {
  const object = (record: Record<string, unknown>): string =>
    `{\n${Object.entries(record)
      .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
      .join(',\n')}\n}`;
  const array = (items: readonly unknown[]): string =>
    `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]`;
  return `{\n"services":${object(schedule.services)},\n"stopSequences":${array(schedule.stopSequences)},\n"trips":${object(schedule.trips)}\n}\n`;
}

function sequenceKey(stopIds: readonly string[]): string {
  return stopIds.join('\u0000');
}

function sortKeys<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => compareStrings(a, b)));
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
