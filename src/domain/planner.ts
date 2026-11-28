// Trip planner: from A to B by bus, directly or with one transfer, walking at both ends.
import { distanceMeters, walkingSeconds, type LatLon } from './geo.ts';

/** Stops within this distance of A or B are candidates to board or get off. */
export const ACCESS_RADIUS_METERS = 700;
/** Without stops in the radius, the nearest one still counts if it is this close. */
export const MAX_ACCESS_METERS = 1500;
/** A transfer may walk to another stop this close. */
export const TRANSFER_RADIUS_METERS = 250;
/** Spare time to make a transfer. */
export const TRANSFER_BUFFER_SECONDS = 90;
/** Spare time to reach the first stop. */
const BOARDING_BUFFER_SECONDS = 15;
/** Only trips leaving within this time are considered. */
export const HORIZON_SECONDS = 90 * 60;
/** A transfer is only offered if it arrives this much earlier than the best direct option. */
const TRANSFER_MIN_GAIN_SECONDS = 5 * 60;
export const MAX_OPTIONS = 5;
// Walks shorter than this are not worth showing as a step.
const MIN_WALK_SECONDS = 30;

export type PlannerStop = LatLon & { index: number };

/** A scheduled trip with its times already in epoch seconds. */
export type PlannerTrip = {
  id: string;
  route: number;
  direction: 0 | 1;
  headsign: string;
  /** Stop indexes, in order. */
  stops: readonly number[];
  /** Epoch seconds at each stop. */
  times: readonly number[];
  /** Index into Network.paths, to draw the leg; null when the trip has no shape. */
  path: number | null;
};

export type WalkLeg = { kind: 'walk'; from: LatLon; to: LatLon; seconds: number };
export type BusLeg = {
  kind: 'bus';
  trip: PlannerTrip;
  /** Positions in trip.stops. */
  board: number;
  alight: number;
};
export type PlanLeg = WalkLeg | BusLeg;

export type PlanOption = {
  legs: PlanLeg[];
  /** Epoch seconds when the rider must leave A. */
  leave: number;
  /** Epoch seconds at B. */
  arrive: number;
  transfers: number;
};

type Access = Map<number, number>;

/** Stops a rider can walk to from a point, with the walking seconds. */
export function accessStops(stops: readonly PlannerStop[], point: LatLon): Access {
  const access: Access = new Map();
  let nearest: { index: number; meters: number } | undefined;
  for (const stop of stops) {
    const meters = distanceMeters(point, stop);
    if (meters <= ACCESS_RADIUS_METERS) access.set(stop.index, walkingSeconds(meters));
    if (!nearest || meters < nearest.meters) nearest = { index: stop.index, meters };
  }
  if (access.size === 0 && nearest && nearest.meters <= MAX_ACCESS_METERS) {
    access.set(nearest.index, walkingSeconds(nearest.meters));
  }
  return access;
}

/** For each stop, the stops within the transfer radius (itself included) and the walk to them. */
export function transferNeighbours(
  stops: readonly PlannerStop[],
): Map<number, Map<number, number>> {
  const neighbours = new Map<number, Map<number, number>>();
  for (const a of stops) {
    const list = new Map<number, number>([[a.index, 0]]);
    for (const b of stops) {
      if (a.index === b.index) continue;
      // Cheap reject before the trigonometry: 0.003° is over 250 m in Córdoba.
      if (Math.abs(a.lat - b.lat) > 0.003 || Math.abs(a.lon - b.lon) > 0.004) continue;
      const meters = distanceMeters(a, b);
      if (meters <= TRANSFER_RADIUS_METERS) list.set(b.index, walkingSeconds(meters));
    }
    neighbours.set(a.index, list);
  }
  return neighbours;
}

type Reached = { arrive: number; trip: PlannerTrip; board: number; alight: number; walk: number };

/**
 * Up to MAX_OPTIONS ways to go from A to B leaving now: the best direct trip per line and
 * direction, the best one-transfer trip per pair of lines (only if clearly faster), and walking
 * when it is short. Sorted by arrival, then fewer transfers.
 */
export function planTrip({
  from,
  to,
  now,
  stops,
  trips,
  neighbours,
}: {
  from: LatLon;
  to: LatLon;
  /** Epoch seconds. */
  now: number;
  stops: readonly PlannerStop[];
  trips: readonly PlannerTrip[];
  neighbours: ReadonlyMap<number, ReadonlyMap<number, number>>;
}): PlanOption[] {
  const origins = accessStops(stops, from);
  const destinations = accessStops(stops, to);
  const stopsByIndex = new Map(stops.map((stop) => [stop.index, stop]));
  const active = trips.filter(
    (trip) => (trip.times.at(-1) ?? 0) >= now && (trip.times[0] ?? 0) <= now + HORIZON_SECONDS,
  );

  // Round 1: board near A.
  const firstLeg = new Map<number, Reached>();
  const direct: Reached[] = [];
  for (const trip of active) {
    const board = boardingPosition(trip, (stop) => {
      const walk = origins.get(stop);
      return walk === undefined ? undefined : now + walk + BOARDING_BUFFER_SECONDS;
    });
    if (board === undefined) continue;
    const walk = origins.get(trip.stops[board] ?? -1) ?? 0;
    for (let alight = board + 1; alight < trip.stops.length; alight++) {
      const stop = trip.stops[alight] ?? -1;
      const arrive = trip.times[alight] ?? 0;
      const reached = { arrive, trip, board, alight, walk };
      if (arrive < (firstLeg.get(stop)?.arrive ?? Infinity)) firstLeg.set(stop, reached);
      const walkToB = destinations.get(stop);
      if (walkToB !== undefined) direct.push({ ...reached, arrive: arrive + walkToB });
    }
  }

  // Round 2: from where round 1 arrives, walk to a nearby stop and take another line.
  const reachable = new Map<number, { time: number; via: Reached; walk: number }>();
  for (const [stop, reached] of firstLeg) {
    for (const [neighbour, walk] of neighbours.get(stop) ?? []) {
      const time = reached.arrive + walk + TRANSFER_BUFFER_SECONDS;
      if (time < (reachable.get(neighbour)?.time ?? Infinity)) {
        reachable.set(neighbour, { time, via: reached, walk });
      }
    }
  }
  const transfers: { first: Reached; second: Reached; transferWalk: number }[] = [];
  for (const trip of active) {
    const board = boardingPosition(trip, (stop) => {
      const entry = reachable.get(stop);
      return entry && entry.via.trip.route !== trip.route ? entry.time : undefined;
    });
    if (board === undefined) continue;
    const entry = reachable.get(trip.stops[board] ?? -1);
    if (!entry) continue;
    for (let alight = board + 1; alight < trip.stops.length; alight++) {
      const walkToB = destinations.get(trip.stops[alight] ?? -1);
      if (walkToB === undefined) continue;
      transfers.push({
        first: entry.via,
        second: { arrive: (trip.times[alight] ?? 0) + walkToB, trip, board, alight, walk: 0 },
        transferWalk: entry.walk,
      });
    }
  }

  const options: PlanOption[] = [];
  const bestDirect = bestBy(
    direct,
    (r) => `${String(r.trip.route)}/${String(r.trip.direction)}`,
    (r) => r.arrive,
  );
  for (const reached of bestDirect) {
    options.push(directOption(reached, from, to, stopsByIndex, destinations));
  }
  const fastestDirect = Math.min(...bestDirect.map((r) => r.arrive));
  const bestTransfers = bestBy(
    transfers,
    (t) => `${String(t.first.trip.route)}>${String(t.second.trip.route)}`,
    (t) => t.second.arrive,
  ).filter((t) => t.second.arrive <= fastestDirect - TRANSFER_MIN_GAIN_SECONDS);
  for (const transfer of bestTransfers) {
    options.push(transferOption(transfer, from, to, stopsByIndex, destinations));
  }
  const walkMeters = distanceMeters(from, to);
  if (walkMeters <= MAX_ACCESS_METERS) {
    const seconds = walkingSeconds(walkMeters);
    options.push({
      legs: [{ kind: 'walk', from, to, seconds }],
      leave: now,
      arrive: now + seconds,
      transfers: 0,
    });
  }
  return options
    .sort((a, b) => a.arrive - b.arrive || a.transfers - b.transfers)
    .slice(0, MAX_OPTIONS);
}

/** Position in the trip of the best stop to board: earliest that can be reached in time. */
function boardingPosition(
  trip: PlannerTrip,
  readyAt: (stop: number) => number | undefined,
): number | undefined {
  // The last stop is drop-off only.
  for (let position = 0; position < trip.stops.length - 1; position++) {
    const ready = readyAt(trip.stops[position] ?? -1);
    if (ready !== undefined && (trip.times[position] ?? 0) >= ready) return position;
  }
  return undefined;
}

function bestBy<T>(items: readonly T[], key: (item: T) => string, score: (item: T) => number): T[] {
  const best = new Map<string, T>();
  for (const item of items) {
    const current = best.get(key(item));
    if (current === undefined || score(item) < score(current)) best.set(key(item), item);
  }
  return [...best.values()];
}

function walkLeg(from: LatLon, to: LatLon, seconds: number): WalkLeg[] {
  return seconds < MIN_WALK_SECONDS ? [] : [{ kind: 'walk', from, to, seconds }];
}

function directOption(
  reached: Reached,
  from: LatLon,
  to: LatLon,
  stops: ReadonlyMap<number, PlannerStop>,
  destinations: Access,
): PlanOption {
  const { trip, board, alight, walk } = reached;
  const boardStop = stops.get(trip.stops[board] ?? -1) ?? from;
  const alightStop = stops.get(trip.stops[alight] ?? -1) ?? to;
  return {
    legs: [
      ...walkLeg(from, boardStop, walk),
      { kind: 'bus', trip, board, alight },
      ...walkLeg(alightStop, to, destinations.get(trip.stops[alight] ?? -1) ?? 0),
    ],
    leave: (trip.times[board] ?? 0) - walk - BOARDING_BUFFER_SECONDS,
    arrive: reached.arrive,
    transfers: 0,
  };
}

function transferOption(
  { first, second, transferWalk }: { first: Reached; second: Reached; transferWalk: number },
  from: LatLon,
  to: LatLon,
  stops: ReadonlyMap<number, PlannerStop>,
  destinations: Access,
): PlanOption {
  const stopAt = (trip: PlannerTrip, position: number): LatLon =>
    stops.get(trip.stops[position] ?? -1) ?? from;
  return {
    legs: [
      ...walkLeg(from, stopAt(first.trip, first.board), first.walk),
      { kind: 'bus', trip: first.trip, board: first.board, alight: first.alight },
      ...walkLeg(stopAt(first.trip, first.alight), stopAt(second.trip, second.board), transferWalk),
      { kind: 'bus', trip: second.trip, board: second.board, alight: second.alight },
      ...walkLeg(
        stopAt(second.trip, second.alight),
        to,
        destinations.get(second.trip.stops[second.alight] ?? -1) ?? 0,
      ),
    ],
    leave: (first.trip.times[first.board] ?? 0) - first.walk - BOARDING_BUFFER_SECONDS,
    arrive: second.arrive,
    transfers: 1,
  };
}
