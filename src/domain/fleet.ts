// The buses on the map at an instant: live ones from GPS readings moved along their paths, or,
// when there is no GPS, every trip where its schedule says it should be.
import {
  advance,
  applyReading,
  nextStopIndex,
  readingLimit,
  scheduledDistance,
  scheduledSpeed,
  scheduledTimeAt,
  tripServiceDay,
  type ServiceDay,
  type Tracker,
} from './busPosition.ts';
import type { DaySchedule, Network, NetworkPath, Trip } from './network.ts';
import { pointAt, projectOnPath, type LonLat } from './pathGeometry.ts';
import type { PlannerTrip } from './planner.ts';
import type { LiveVehicle } from './vehicles.ts';

/** A bus waiting at its first stop ahead of time is on time, not early. */
const TERMINAL_METERS = 60;
/** Without a previous reading, the GPS is matched to the path this far around the schedule. */
const SCHEDULE_WINDOW_METERS = 2000;
// Readings a little behind the previous one are GPS noise, not the bus going back.
const BACKWARDS_WINDOW_METERS = 100;

export type LoadedDay = ServiceDay & { schedule: DaySchedule };

export type FleetContext = {
  network: Network;
  /** Service days whose schedule is loaded (today and yesterday). */
  days: readonly LoadedDay[];
};

export type BusView = {
  /** Stable while the bus runs: fleet number, or trip id for scheduled buses. */
  key: string;
  route: number;
  position: LonLat;
  live: boolean;
  /** null for a GPS bus whose trip is not in the static schedule. */
  trip: Trip | null;
  /** Epoch seconds of the trip's service day start. */
  dayStart: number | null;
  /** Meters along the trip's path. */
  distance: number | null;
  /** Seconds behind schedule (negative: ahead); null when unknown. */
  delay: number | null;
  vehicle: LiveVehicle | null;
};

type TripMatch = { trip: Trip; path: NetworkPath; dayStart: number };

/** Trip of a GPS reading on the loaded days, with its path. */
export function findTrip(context: FleetContext, tripId: string, now: number): TripMatch | null {
  const candidates = context.days.filter((day) => day.schedule.tripsById.has(tripId));
  const first = candidates[0]?.schedule.tripsById.get(tripId);
  if (!first) return null;
  const day = tripServiceDay(first, candidates, now);
  const trip = day?.schedule.tripsById.get(tripId);
  const path =
    trip?.path === null || trip === undefined ? undefined : context.network.paths[trip.path];
  return day && trip && path ? { trip, path, dayStart: day.start } : null;
}

/**
 * Folds the latest GPS readings into the trackers: each reading is projected on its trip's path,
 * near where the bus was or, for a new bus, near where its schedule puts it.
 * @returns {Map<string, Tracker>} Trackers of the buses in the feed only.
 */
export function ingestVehicles(
  trackers: ReadonlyMap<string, Tracker>,
  vehicles: readonly LiveVehicle[],
  context: FleetContext,
  now: number,
): Map<string, Tracker> {
  const next = new Map<string, Tracker>();
  for (const vehicle of vehicles) {
    const match = findTrip(context, vehicle.tripId, now);
    const shape = match && context.network.shapes.get(match.path.shapeId);
    if (!match || !shape) continue;
    const previous = trackers.get(vehicle.id);
    const expected = expectedDistance(match.trip, match.path, vehicle.timestamp - match.dayStart);
    // Loops start and end at the same place: search near where the bus should be, not anywhere.
    const [from, to] =
      previous?.tripId === vehicle.tripId
        ? [previous.readingDistance - BACKWARDS_WINDOW_METERS, Number.POSITIVE_INFINITY]
        : [expected - SCHEDULE_WINDOW_METERS, expected + SCHEDULE_WINDOW_METERS];
    const projection =
      projectOnPath(shape.points, shape.distances, [vehicle.lon, vehicle.lat], from, to) ??
      projectOnPath(shape.points, shape.distances, [vehicle.lon, vehicle.lat]);
    if (!projection) continue;
    next.set(
      vehicle.id,
      applyReading(previous, {
        tripId: vehicle.tripId,
        time: vehicle.timestamp,
        distance: projection.distance,
      }),
    );
  }
  return next;
}

/**
 * Live buses at `now`. Trackers are advanced in place (they are the app's frame state); buses
 * whose trip is unknown are drawn at their raw GPS position.
 */
export function liveBuses(
  trackers: Map<string, Tracker>,
  vehicles: readonly LiveVehicle[],
  context: FleetContext,
  now: number,
): BusView[] {
  const routeIndex = new Map(context.network.routes.map((route) => [route.id, route.index]));
  return vehicles.flatMap((vehicle): BusView[] => {
    const route = routeIndex.get(vehicle.routeId);
    if (route === undefined) return [];
    const tracker = trackers.get(vehicle.id);
    const match = tracker && findTrip(context, vehicle.tripId, now);
    const shape = match && context.network.shapes.get(match.path.shapeId);
    if (!tracker || !match || !shape) {
      return [
        {
          key: vehicle.id,
          route,
          position: [vehicle.lon, vehicle.lat],
          live: true,
          trip: match?.trip ?? null,
          dayStart: match?.dayStart ?? null,
          distance: null,
          delay: null,
          vehicle,
        },
      ];
    }
    const { trip, path, dayStart } = match;
    const advanced = advance(
      tracker,
      now,
      scheduledSpeed(trip, path, tracker.readingDistance),
      readingLimit(path, tracker.readingDistance),
    );
    trackers.set(vehicle.id, advanced);
    const distance = advanced.shown;
    return [
      {
        key: vehicle.id,
        route,
        position: pointAt(shape.points, shape.distances, distance),
        live: true,
        trip,
        dayStart,
        distance,
        delay: delayAt(trip, path, dayStart, distance, now),
        vehicle,
      },
    ];
  });
}

/** Every trip running at `now`, where its schedule puts it. */
export function scheduledBuses(context: FleetContext, now: number): BusView[] {
  const buses: BusView[] = [];
  for (const day of context.days) {
    const time = now - day.start;
    for (const trip of day.schedule.trips) {
      if (trip.path === null) continue;
      const path = context.network.paths[trip.path];
      const shape = path && context.network.shapes.get(path.shapeId);
      const distance = path ? scheduledDistance(trip, path, time) : null;
      if (!shape || distance === null) continue;
      buses.push({
        key: `${trip.id}@${day.date}`,
        route: trip.route,
        position: pointAt(shape.points, shape.distances, distance),
        live: false,
        trip,
        dayStart: day.start,
        distance,
        delay: null,
        vehicle: null,
      });
    }
  }
  return buses;
}

/** Where the schedule puts a trip, clamped to its first and last stops outside its times. */
function expectedDistance(trip: Trip, path: NetworkPath, serviceSeconds: number): number {
  const scheduled = scheduledDistance(trip, path, serviceSeconds);
  if (scheduled !== null) return scheduled;
  return serviceSeconds < (trip.times[0] ?? 0)
    ? (path.stopDistances[0] ?? 0)
    : (path.stopDistances.at(-1) ?? 0);
}

/** Seconds behind schedule at a distance; a bus waiting at its first stop counts as on time. */
export function delayAt(
  trip: Trip,
  path: Pick<NetworkPath, 'stopDistances'>,
  dayStart: number,
  distance: number,
  now: number,
): number {
  const delay = Math.round(now - (dayStart + scheduledTimeAt(trip, path, distance)));
  const atTerminal = distance - (path.stopDistances[0] ?? 0) < TERMINAL_METERS;
  return atTerminal && delay < 0 ? 0 : delay;
}

/** Index in the trip of the next stop of a bus; null when unknown or at the end. */
export function busNextStop(bus: BusView, network: Network): number | null {
  if (bus.trip?.path == null || bus.distance === null) return null;
  const path = network.paths[bus.trip.path];
  return path ? nextStopIndex(path, bus.distance) : null;
}

/** The bus running a trip, a live one first; with `liveOnly`, never one placed by the schedule. */
export function tripBus(
  buses: readonly BusView[],
  tripId: string,
  liveOnly = false,
): BusView | undefined {
  const live = buses.find((bus) => bus.live && bus.trip?.id === tripId);
  if (live || liveOnly) return live;
  return buses.find((bus) => bus.trip?.id === tripId);
}

/** Trips of the loaded days with their scheduled times in epoch seconds. */
export function plannerTrips(days: readonly LoadedDay[]): PlannerTrip[] {
  return days.flatMap((day) =>
    day.schedule.trips.map((trip) => ({
      id: trip.id,
      route: trip.route,
      direction: trip.direction,
      headsign: trip.headsign,
      stops: trip.stops,
      times: trip.times.map((time) => day.start + time),
      path: trip.path,
    })),
  );
}
