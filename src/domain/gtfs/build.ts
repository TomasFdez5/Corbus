import { z } from 'astro/zod';

import { servicePeriod } from './calendar.ts';
import { parseGtfsCsv } from './parse.ts';
import { buildPaths } from './paths.ts';
import { buildPatterns, stopRoutes } from './patterns.ts';
import {
  cleanRouteLongName,
  compareShortNames,
  lineTextColor,
  normalizeHexColor,
  routeSlug,
} from './routes.ts';
import {
  calendarDateRowSchema,
  calendarRowSchema,
  feedInfoRowSchema,
  gtfsMetaSchema,
  pathsSchema,
  patternsSchema,
  routeRowSchema,
  routesSchema,
  scheduleSchema,
  shapeRowSchema,
  shapesSchema,
  stopRowSchema,
  stopsSchema,
  stopTimeRowSchema,
  tripRowSchema,
  type GtfsData,
  type Route,
  type RoutePattern,
  type Stop,
} from './schema.ts';
import { buildSchedule, serializeSchedule } from './schedule.ts';
import { buildShapes } from './shapes.ts';
import { parseGtfsTime } from './time.ts';

export const REQUIRED_GTFS_FILES = [
  'calendar.txt',
  'calendar_dates.txt',
  'feed_info.txt',
  'routes.txt',
  'shapes.txt',
  'stops.txt',
  'stop_times.txt',
  'trips.txt',
] as const;

export type GtfsFileName = (typeof REQUIRED_GTFS_FILES)[number];
export type GtfsFiles = Record<GtfsFileName, Uint8Array | string>;

export type GtfsSource = {
  /** NAP file id; 0 for a local zip. */
  fileId: number;
  updatedAt: string;
};

const isoDateTime = z.iso.datetime({ offset: true, local: true });

/**
 * Builds the validated JSON data for src/data/gtfs/ from the raw GTFS files.
 * Output order is deterministic so that weekly diffs stay small.
 * @throws {Error} On invalid input, broken references or output that fails its schema.
 */
export function buildGtfsData(files: GtfsFiles, source: GtfsSource, builtAt: string): GtfsData {
  const calendar = parseGtfsCsv(files['calendar.txt'], calendarRowSchema, 'calendar.txt');
  // Service days are only read from calendar_dates.txt; fail loudly if the publisher changes that.
  if (calendar.length > 0) {
    throw new Error('calendar.txt now has rows: servicePeriod() must take it into account');
  }
  const calendarDates = parseGtfsCsv(
    files['calendar_dates.txt'],
    calendarDateRowSchema,
    'calendar_dates.txt',
  );
  const [feedInfo] = parseGtfsCsv(files['feed_info.txt'], feedInfoRowSchema, 'feed_info.txt');
  if (!feedInfo) {
    throw new Error('feed_info.txt has no rows');
  }
  const routeRows = parseGtfsCsv(files['routes.txt'], routeRowSchema, 'routes.txt');
  const stopRows = parseGtfsCsv(files['stops.txt'], stopRowSchema, 'stops.txt');
  const trips = parseGtfsCsv(files['trips.txt'], tripRowSchema, 'trips.txt');
  const stopTimes = parseGtfsCsv(files['stop_times.txt'], stopTimeRowSchema, 'stop_times.txt');
  const shapeRows = parseGtfsCsv(files['shapes.txt'], shapeRowSchema, 'shapes.txt');

  // Validates every time now so later phases can rely on them.
  for (const stopTime of stopTimes) {
    parseGtfsTime(stopTime.arrival_time);
    parseGtfsTime(stopTime.departure_time);
  }

  const routes: Route[] = routeRows
    .map((row) => {
      const color = normalizeHexColor(row.route_color);
      return {
        id: row.route_id,
        slug: routeSlug(row.route_short_name),
        shortName: row.route_short_name,
        longName: cleanRouteLongName(row.route_long_name) || row.route_short_name,
        color,
        textColor: lineTextColor(color),
      };
    })
    .sort((a, b) => compareShortNames(a.shortName, b.shortName));

  const routeOrder = new Map(routes.map((route, index) => [route.id, index]));
  const compareRouteIds = (a: string, b: string): number =>
    (routeOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (routeOrder.get(b) ?? Number.MAX_SAFE_INTEGER);

  const routesByStop = stopRoutes(trips, stopTimes, compareRouteIds);
  const stops: Stop[] = stopRows
    .map((row) => ({
      id: row.stop_id,
      name: row.stop_name,
      lat: row.stop_lat,
      lon: row.stop_lon,
      routeIds: routesByStop.get(row.stop_id) ?? [],
    }))
    .sort((a, b) => compareShortNames(a.id, b.id));

  const stopNames = new Map(stops.map((stop) => [stop.id, stop.name]));
  const patterns: RoutePattern[] = buildPatterns(trips, stopTimes)
    .map((pattern) => ({
      ...pattern,
      // Fall back to the last stop when no trip of the pattern has a headsign.
      headsign: pattern.headsign || (stopNames.get(pattern.stopIds.at(-1) ?? '') ?? ''),
    }))
    .sort((a, b) => compareRouteIds(a.routeId, b.routeId) || a.directionId - b.directionId);

  const schedule = scheduleSchema.parse(buildSchedule(trips, stopTimes, calendarDates));
  const shapes = shapesSchema.parse(
    buildShapes(
      shapeRows,
      new Set(Object.values(schedule.trips).flatMap((trip) => trip.shapeId ?? [])),
    ),
  );
  const period = servicePeriod(calendarDates);
  const data: GtfsData = {
    meta: gtfsMetaSchema.parse({
      feedVersion: feedInfo.feed_version,
      sourceFileId: source.fileId,
      sourceUpdatedAt: isoDateTime.parse(source.updatedAt),
      serviceStart: period.start,
      serviceEnd: period.end,
      builtAt,
    }),
    routes: routesSchema.parse(routes),
    stops: stopsSchema.parse(stops),
    patterns: patternsSchema.parse(patterns),
    shapes,
    paths: pathsSchema.parse(buildPaths(schedule, shapes, stops)),
    schedule,
  };
  assertReferences(data);
  return data;
}

/** @throws {Error} When a route, stop, pattern or shape reference points to an id that does not exist. */
export function assertReferences({
  routes,
  stops,
  patterns,
  shapes,
}: Pick<GtfsData, 'routes' | 'stops' | 'patterns' | 'shapes'>): void {
  const routeIds = new Set(routes.map((route) => route.id));
  const stopIds = new Set(stops.map((stop) => stop.id));
  const unique = (values: readonly string[], label: string): void => {
    if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}`);
  };
  unique(
    routes.map((route) => route.id),
    'route id',
  );
  unique(
    routes.map((route) => route.slug),
    'route slug',
  );
  unique(
    stops.map((stop) => stop.id),
    'stop id',
  );

  for (const stop of stops) {
    for (const routeId of stop.routeIds) {
      if (!routeIds.has(routeId)) throw new Error(`Stop ${stop.id} references route ${routeId}`);
    }
  }
  for (const pattern of patterns) {
    if (!routeIds.has(pattern.routeId)) {
      throw new Error(`Pattern references unknown route ${pattern.routeId}`);
    }
    for (const stopId of pattern.stopIds) {
      if (!stopIds.has(stopId)) {
        throw new Error(
          `Pattern ${pattern.routeId}/${String(pattern.directionId)} references stop ${stopId}`,
        );
      }
    }
    if (pattern.shapeId !== null && !Object.hasOwn(shapes, pattern.shapeId)) {
      throw new Error(
        `Pattern ${pattern.routeId}/${String(pattern.directionId)} references shape ${pattern.shapeId}`,
      );
    }
  }
}

export type GtfsOutputFile =
  | 'meta.json'
  | 'routes.json'
  | 'stops.json'
  | 'patterns.json'
  | 'shapes.json'
  | 'paths.json'
  | 'schedule.json';

/**
 * Serializes the data into the files written to src/data/gtfs/.
 * Arrays use one record per line: compact, yet diff-friendly.
 */
export function serializeGtfsData(data: GtfsData): Record<GtfsOutputFile, string> {
  return {
    'meta.json': `${JSON.stringify(data.meta, null, 2)}\n`,
    'routes.json': serializeArray(data.routes),
    'stops.json': serializeArray(data.stops),
    'patterns.json': serializeArray(data.patterns),
    'shapes.json': serializeRecord(data.shapes),
    'paths.json': serializeArray(data.paths),
    'schedule.json': serializeSchedule(data.schedule),
  };
}

function serializeArray(items: readonly unknown[]): string {
  return `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]\n`;
}

function serializeRecord(record: Readonly<Record<string, unknown>>): string {
  const lines = Object.entries(record).map(
    ([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`,
  );
  return `{\n${lines.join(',\n')}\n}\n`;
}
