// Static data the map app downloads: the network (/datos/red.json) and one schedule file per
// service day (/datos/dia/YYYYMMDD.json). Compact tuples keep them small; decode* turns them into
// the shapes the app works with.
import { cumulativeDistances, type LonLat } from './pathGeometry.ts';
import type { LineTextColor, Route, Schedule, Shapes, Stop, TripPath } from './gtfs/schema.ts';
import { summarizeLines, type Frequency } from './lineSummary.ts';

// 5 decimals of a degree are ~1 m.
const COORDINATE_DECIMALS = 5;
/** Destinations kept per stop to tell same-name stops apart ("hacia Sector Sur y Fátima"). */
const TOWARDS_LIMIT = 2;

/** [id, slug, shortName, longName, color, textColor] */
export type NetworkRouteEntry = [string, string, string, string, string, LineTextColor];
/** [id, name, lat, lon, route indexes, most common destinations of the trips that stop there] */
export type NetworkStopEntry = [string, string, number, number, number[], string[]];
/** [sequence index, shape id, meters along the shape of each stop] */
export type NetworkPathEntry = [number, string, number[]];
/** [first departure, last departure, usual gap from, to], in seconds of the service day */
export type FrequencyEntry = [number, number, number, number];
/** [direction, main sequence index, headsign, frequencies by day type (null: no service)] */
export type LineDirectionEntry = [0 | 1, number, string, (FrequencyEntry | null)[]];

export type NetworkData = {
  /** Identifies the data set: a day only decodes with the network it was built with. */
  version: string;
  /** First and last service days, YYYYMMDD. */
  serviceStart: string;
  serviceEnd: string;
  routes: NetworkRouteEntry[];
  stops: NetworkStopEntry[];
  /** Stop indexes of each distinct stop sequence. */
  sequences: number[][];
  /** shape id → flat [lon, lat, lon, lat, …]. */
  shapes: Record<string, number[]>;
  paths: NetworkPathEntry[];
  /** Shape ids each route runs on, by route index. */
  routeShapes: string[][];
  /** Each route's directions as its printed sheet shows them, by route index. */
  lineDirections: LineDirectionEntry[][];
};

/** [trip id, route index, direction, sequence index, path index or -1, headsign index, first time, template index] */
export type DayTripEntry = [string, number, 0 | 1, number, number, number, number, number];

export type DayData = {
  /** Same as the version of its NetworkData. */
  version: string;
  /** Service date, YYYYMMDD. */
  date: string;
  headsigns: string[];
  /** Seconds from the first stop to each stop. */
  templates: number[][];
  trips: DayTripEntry[];
};

/** Builds /datos/red.json from the generated GTFS data. */
export function buildNetworkData({
  version,
  serviceStart,
  serviceEnd,
  routes,
  stops,
  schedule,
  shapes,
  paths,
}: {
  version: string;
  serviceStart: string;
  serviceEnd: string;
  routes: readonly Route[];
  stops: readonly Stop[];
  schedule: Pick<Schedule, 'services' | 'stopSequences' | 'trips'>;
  shapes: Shapes;
  paths: readonly TripPath[];
}): NetworkData {
  const shapesByRoute = new Map<string, Set<string>>();
  for (const trip of Object.values(schedule.trips)) {
    if (trip.shapeId === null || !Object.hasOwn(shapes, trip.shapeId)) continue;
    const set = shapesByRoute.get(trip.routeId) ?? new Set<string>();
    set.add(trip.shapeId);
    shapesByRoute.set(trip.routeId, set);
  }
  const routeIndex = new Map(routes.map((route, index) => [route.id, index]));
  const stopIndex = new Map(stops.map((stop, index) => [stop.id, index]));
  const towards = stopDestinations(schedule);
  return {
    version,
    serviceStart: serviceStart.replaceAll('-', ''),
    serviceEnd: serviceEnd.replaceAll('-', ''),
    routes: routes.map((route) => [
      route.id,
      route.slug,
      route.shortName,
      route.longName,
      route.color,
      route.textColor,
    ]),
    stops: stops.map((stop) => [
      stop.id,
      stop.name,
      round(stop.lat),
      round(stop.lon),
      stop.routeIds.flatMap((id) => routeIndex.get(id) ?? []),
      towards.get(stop.id) ?? [],
    ]),
    sequences: schedule.stopSequences.map((stopIds) =>
      stopIds.map((stopId) => {
        const index = stopIndex.get(stopId);
        if (index === undefined) throw new Error(`Stop sequence references stop ${stopId}`);
        return index;
      }),
    ),
    shapes: Object.fromEntries(Object.entries(shapes).map(([id, points]) => [id, points.flat()])),
    paths: paths.map((path) => [path.sequence, path.shapeId, path.stopDistances]),
    routeShapes: routes.map((route) => [...(shapesByRoute.get(route.id) ?? [])].sort()),
    lineDirections: summarizeLines(
      schedule,
      routes.map((route) => route.id),
    ).map((directions) =>
      directions.map(({ direction, sequence, headsign, frequencies }) => [
        direction,
        sequence,
        headsign,
        frequencies.map((frequency) =>
          frequency ? [frequency.first, frequency.last, frequency.gapMin, frequency.gapMax] : null,
        ),
      ]),
    ),
  };
}

/**
 * The most common headsigns of the trips that stop at each stop, most frequent first. A trip's last
 * stop is left out: nobody boards there towards its own destination.
 * @param {Pick<Schedule, 'stopSequences' | 'trips'>} schedule - Stop sequences and trips.
 * @returns {Map<string, string[]>} Stop id → up to TOWARDS_LIMIT destinations.
 */
export function stopDestinations(
  schedule: Pick<Schedule, 'stopSequences' | 'trips'>,
): Map<string, string[]> {
  const counts = new Map<string, Map<string, number>>();
  for (const trip of Object.values(schedule.trips)) {
    const headsign = trip.headsign.trim();
    const sequence = schedule.stopSequences[trip.sequence];
    if (headsign === '' || !sequence) continue;
    for (const stopId of sequence.slice(0, -1)) {
      const byHeadsign = counts.get(stopId) ?? new Map<string, number>();
      byHeadsign.set(headsign, (byHeadsign.get(headsign) ?? 0) + 1);
      counts.set(stopId, byHeadsign);
    }
  }
  return new Map(
    [...counts].map(([stopId, byHeadsign]) => [
      stopId,
      [...byHeadsign]
        .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, 'es'))
        .slice(0, TOWARDS_LIMIT)
        .map(([headsign]) => headsign),
    ]),
  );
}

/**
 * Builds /datos/dia/YYYYMMDD.json: every trip that runs on the service date. Trips are sorted by
 * first time, then id, and repeated time patterns are stored once.
 */
export function buildDayData({
  version,
  date,
  schedule,
  routes,
  paths,
}: {
  version: string;
  date: string;
  schedule: Schedule;
  routes: readonly Pick<Route, 'id'>[];
  paths: readonly Pick<TripPath, 'sequence' | 'shapeId'>[];
}): DayData {
  const routeIndex = new Map(routes.map((route, index) => [route.id, index]));
  const pathIndex = new Map(
    paths.map((path, index) => [`${String(path.sequence)}\u0000${path.shapeId}`, index]),
  );
  const running = new Set(
    Object.entries(schedule.services)
      .filter(([, dates]) => dates.includes(date))
      .map(([serviceId]) => serviceId),
  );
  const headsigns = new Map<string, number>();
  const templates = new Map<string, number>();
  const intern = (map: Map<string, number>, key: string): number => {
    const index = map.get(key) ?? map.size;
    map.set(key, index);
    return index;
  };

  const trips: DayTripEntry[] = Object.entries(schedule.trips)
    .filter(([, trip]) => running.has(trip.serviceId))
    .sort(([idA, a], [idB, b]) => (a.times[0] ?? 0) - (b.times[0] ?? 0) || compare(idA, idB))
    .map(([tripId, trip]) => {
      const start = trip.times[0] ?? 0;
      const route = routeIndex.get(trip.routeId);
      if (route === undefined) throw new Error(`Trip ${tripId} references route ${trip.routeId}`);
      const path =
        trip.shapeId === null
          ? -1
          : (pathIndex.get(`${String(trip.sequence)}\u0000${trip.shapeId}`) ?? -1);
      return [
        tripId,
        route,
        trip.directionId,
        trip.sequence,
        path,
        intern(headsigns, trip.headsign),
        start,
        intern(templates, trip.times.map((time) => time - start).join(',')),
      ];
    });

  return {
    version,
    date,
    headsigns: [...headsigns.keys()],
    templates: [...templates.keys()].map((key) => key.split(',').map(Number)),
    trips,
  };
}

// Decoded forms used by the app.

/** One way of a line, as its sheet shows it. */
export type RouteDirection = {
  direction: 0 | 1;
  /** Stop indexes of its main stop sequence, in order. */
  stops: number[];
  headsign: string;
  /** By DayType (weekdays, Saturdays, Sundays and holidays); null without service. */
  frequencies: (Frequency | null)[];
};

export type NetworkRoute = {
  index: number;
  /** Shape ids the route runs on. */
  shapes: string[];
  /** Its directions, direction 0 first; empty when it has no trips. */
  directions: RouteDirection[];
  id: string;
  slug: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: LineTextColor;
};

export type NetworkStop = {
  index: number;
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Route indexes serving the stop. */
  routes: number[];
  /** Most common destinations of the trips that stop here; empty for terminals only. */
  towards: string[];
};

export type NetworkShape = { points: LonLat[]; distances: number[] };

export type NetworkPath = {
  /** Stop indexes, in order. */
  stops: number[];
  shapeId: string;
  /** Meters along the shape of each stop. */
  stopDistances: number[];
};

export type Network = {
  version: string;
  serviceStart: string;
  serviceEnd: string;
  routes: NetworkRoute[];
  stops: NetworkStop[];
  sequences: number[][];
  shapes: Map<string, NetworkShape>;
  paths: NetworkPath[];
};

export type Trip = {
  id: string;
  route: number;
  direction: 0 | 1;
  /** Stop indexes, in order. */
  stops: number[];
  /** Index into Network.paths; null when the trip has no shape. */
  path: number | null;
  headsign: string;
  /** Service-day seconds at each stop. */
  times: number[];
};

export type DaySchedule = { date: string; trips: Trip[]; tripsById: Map<string, Trip> };

export function decodeNetwork(data: NetworkData): Network {
  const shapes = new Map<string, NetworkShape>();
  for (const [id, flat] of Object.entries(data.shapes)) {
    const points: LonLat[] = [];
    for (let index = 0; index + 1 < flat.length; index += 2) {
      points.push([flat[index] ?? 0, flat[index + 1] ?? 0]);
    }
    shapes.set(id, { points, distances: cumulativeDistances(points) });
  }
  return {
    version: data.version,
    serviceStart: data.serviceStart,
    serviceEnd: data.serviceEnd,
    routes: data.routes.map(([id, slug, shortName, longName, color, textColor], index) => ({
      index,
      shapes: data.routeShapes[index] ?? [],
      directions: (data.lineDirections[index] ?? []).map(
        ([direction, sequence, headsign, frequencies]) => ({
          direction,
          stops: data.sequences[sequence] ?? [],
          headsign,
          frequencies: frequencies.map((entry) =>
            entry ? { first: entry[0], last: entry[1], gapMin: entry[2], gapMax: entry[3] } : null,
          ),
        }),
      ),
      id,
      slug,
      shortName,
      longName,
      color,
      textColor,
    })),
    stops: data.stops.map(([id, name, lat, lon, routes, towards], index) => ({
      index,
      id,
      name,
      lat,
      lon,
      routes,
      towards,
    })),
    sequences: data.sequences,
    shapes,
    paths: data.paths.map(([sequence, shapeId, stopDistances]) => ({
      stops: data.sequences[sequence] ?? [],
      shapeId,
      stopDistances,
    })),
  };
}

/** Throws when the day comes from another data set (one of the two was cached before a deploy). */
export function decodeDay(
  data: DayData,
  network: Pick<Network, 'version' | 'sequences'>,
): DaySchedule {
  // Trips point at the network by index: with another version they would show false times.
  if (data.version !== network.version) {
    throw new Error(`Day ${data.date} is from version ${data.version}, not ${network.version}`);
  }
  const trips = data.trips.map(
    ([id, route, direction, sequence, path, headsign, start, template]): Trip => ({
      id,
      route,
      direction,
      stops: network.sequences[sequence] ?? [],
      path: path < 0 ? null : path,
      headsign: data.headsigns[headsign] ?? '',
      times: (data.templates[template] ?? [0]).map((offset) => start + offset),
    }),
  );
  return { date: data.date, trips, tripsById: new Map(trips.map((trip) => [trip.id, trip])) };
}

function round(value: number): number {
  return Number(value.toFixed(COORDINATE_DECIMALS));
}

function compare(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The stops with these ids, in the same order; unknown ids are skipped. */
export function stopsByIds(stops: readonly NetworkStop[], ids: readonly string[]): NetworkStop[] {
  return ids.flatMap((id) => stops.find((stop) => stop.id === id) ?? []);
}

/** The route with this GTFS route id. */
export function routeById(routes: readonly NetworkRoute[], id: string): NetworkRoute | undefined {
  return routes.find((route) => route.id === id);
}
