import type { DirectionId, RoutePattern, StopTimeRow, TripRow } from './schema.ts';

type TripInfo = Pick<TripRow, 'trip_id' | 'route_id' | 'direction_id' | 'trip_headsign'> &
  Partial<Pick<TripRow, 'shape_id'>>;
type StopTimeInfo = Pick<StopTimeRow, 'trip_id' | 'stop_id' | 'stop_sequence'>;

const idCollator = new Intl.Collator('en', { numeric: true });

/**
 * Most frequent ordered stop sequence for each route and direction.
 * Trips with fewer than two stops are ignored (the feed has a few): they describe no path.
 * Ties go to the longer sequence, then to the lexicographically smaller one, so output is stable.
 * The headsign is the most frequent non-empty trip_headsign among trips with the chosen sequence
 * ("" when none has one). The shape is the most frequent shape_id among those trips, null when none
 * has one; ties go to the smaller id.
 * @returns {RoutePattern[]} Sorted by route id, then direction.
 */
export function buildPatterns(
  trips: readonly TripInfo[],
  stopTimes: readonly StopTimeInfo[],
): RoutePattern[] {
  const sequences = tripStopSequences(stopTimes);
  const groups = new Map<
    string,
    { routeId: string; directionId: DirectionId; trips: TripInfo[] }
  >();

  for (const trip of trips) {
    if ((sequences.get(trip.trip_id)?.length ?? 0) < 2) continue;
    const key = `${trip.route_id}\u0000${String(trip.direction_id)}`;
    const group = groups.get(key) ?? {
      routeId: trip.route_id,
      directionId: trip.direction_id,
      trips: [],
    };
    group.trips.push(trip);
    groups.set(key, group);
  }

  const patterns: RoutePattern[] = [];
  for (const { routeId, directionId, trips: groupTrips } of groups.values()) {
    const bySequence = new Map<string, { stopIds: string[]; trips: TripInfo[] }>();
    for (const trip of groupTrips) {
      const stopIds = sequences.get(trip.trip_id) ?? [];
      const key = stopIds.join('\u0000');
      const entry = bySequence.get(key) ?? { stopIds, trips: [] };
      entry.trips.push(trip);
      bySequence.set(key, entry);
    }

    const [best] = [...bySequence.entries()].sort(
      ([keyA, a], [keyB, b]) =>
        b.trips.length - a.trips.length ||
        b.stopIds.length - a.stopIds.length ||
        compareStrings(keyA, keyB),
    );
    if (!best) continue;
    const [, { stopIds, trips: bestTrips }] = best;
    patterns.push({
      routeId,
      directionId,
      headsign:
        mostFrequent(
          bestTrips.map((trip) => trip.trip_headsign.trim()).filter((headsign) => headsign !== ''),
        ) ?? '',
      stopIds,
      shapeId:
        mostFrequent(
          bestTrips.map((trip) => trip.shape_id ?? '').filter((shapeId) => shapeId !== ''),
        ) ?? null,
    });
  }

  return patterns.sort(
    (a, b) => idCollator.compare(a.routeId, b.routeId) || a.directionId - b.directionId,
  );
}

/**
 * Route ids serving each stop, based on every trip (not only the main patterns).
 * @param {(a: string, b: string) => number} compareRouteIds - Order of the route ids in each list.
 * @returns {Map<string, string[]>} Stop id → sorted, unique route ids. Stops without trips are absent.
 */
export function stopRoutes(
  trips: readonly Pick<TripRow, 'trip_id' | 'route_id'>[],
  stopTimes: readonly Pick<StopTimeRow, 'trip_id' | 'stop_id'>[],
  compareRouteIds: (a: string, b: string) => number,
): Map<string, string[]> {
  const routeByTrip = new Map(trips.map((trip) => [trip.trip_id, trip.route_id]));
  const routesByStop = new Map<string, Set<string>>();

  for (const stopTime of stopTimes) {
    const routeId = routeByTrip.get(stopTime.trip_id);
    if (routeId === undefined) continue;
    const routes = routesByStop.get(stopTime.stop_id) ?? new Set<string>();
    routes.add(routeId);
    routesByStop.set(stopTime.stop_id, routes);
  }

  return new Map(
    [...routesByStop].map(([stopId, routes]) => [stopId, [...routes].sort(compareRouteIds)]),
  );
}

function tripStopSequences(stopTimes: readonly StopTimeInfo[]): Map<string, string[]> {
  const byTrip = new Map<string, StopTimeInfo[]>();
  for (const stopTime of stopTimes) {
    const list = byTrip.get(stopTime.trip_id) ?? [];
    list.push(stopTime);
    byTrip.set(stopTime.trip_id, list);
  }
  return new Map(
    [...byTrip].map(([tripId, list]) => [
      tripId,
      list.sort((a, b) => a.stop_sequence - b.stop_sequence).map((stopTime) => stopTime.stop_id),
    ]),
  );
}

function mostFrequent(values: readonly string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const [best] = [...counts].sort(
    ([a, countA], [b, countB]) => countB - countA || compareStrings(a, b),
  );
  return best?.[0];
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
