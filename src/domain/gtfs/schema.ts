import { z } from 'astro/zod';

// Raw GTFS rows: only the columns CorBus uses. Extra columns are stripped; missing ones fail.

const nonEmpty = z.string().trim().min(1);
const numeric = nonEmpty.pipe(z.coerce.number<string>());
const gtfsDate = z.string().regex(/^\d{8}$/, 'Expected YYYYMMDD');

export const routeRowSchema = z.object({
  route_id: nonEmpty,
  route_short_name: nonEmpty,
  route_long_name: z.string(),
  route_color: z.string(),
});

export const stopRowSchema = z.object({
  stop_id: nonEmpty,
  stop_name: nonEmpty,
  stop_lat: numeric,
  stop_lon: numeric,
});

export const tripRowSchema = z.object({
  route_id: nonEmpty,
  service_id: nonEmpty,
  trip_id: nonEmpty,
  trip_headsign: z.string(),
  direction_id: z.enum(['0', '1']).transform((value) => (value === '0' ? 0 : 1)),
  // Optional in GTFS; an empty value also means the trip has no shape.
  shape_id: z.string().trim().optional(),
});

export const shapeRowSchema = z.object({
  shape_id: nonEmpty,
  shape_pt_lat: numeric,
  shape_pt_lon: numeric,
  shape_pt_sequence: nonEmpty.pipe(z.coerce.number<string>().int().nonnegative()),
});

export const stopTimeRowSchema = z.object({
  trip_id: nonEmpty,
  arrival_time: z.string(),
  departure_time: z.string(),
  stop_id: nonEmpty,
  stop_sequence: nonEmpty.pipe(z.coerce.number<string>().int().nonnegative()),
});

export const calendarRowSchema = z.object({
  service_id: nonEmpty,
});

export const calendarDateRowSchema = z.object({
  service_id: nonEmpty,
  date: gtfsDate,
  exception_type: z.enum(['1', '2']),
});

export const feedInfoRowSchema = z.object({
  feed_version: nonEmpty,
});

export type RouteRow = z.output<typeof routeRowSchema>;
export type StopRow = z.output<typeof stopRowSchema>;
export type TripRow = z.output<typeof tripRowSchema>;
export type StopTimeRow = z.output<typeof stopTimeRowSchema>;
export type ShapeRow = z.output<typeof shapeRowSchema>;
export type CalendarDateRow = z.output<typeof calendarDateRowSchema>;
export type FeedInfoRow = z.output<typeof feedInfoRowSchema>;

// Generated JSON formats in src/data/gtfs/.

export type DirectionId = 0 | 1;
export type LineTextColor = '#000000' | '#FFFFFF';

export type GtfsMeta = {
  /** Publisher version from feed_info.txt, e.g. "2026.11". */
  feedVersion: string;
  /** NAP file id; 0 when built from a local zip. */
  sourceFileId: number;
  /** ISO timestamp of the NAP file update (build time for a local zip). */
  sourceUpdatedAt: string;
  /** First service day (YYYY-MM-DD) from calendar_dates.txt. */
  serviceStart: string;
  /** Last service day (YYYY-MM-DD) from calendar_dates.txt; the real expiry date. */
  serviceEnd: string;
  builtAt: string;
};

export type Route = {
  id: string;
  /** Lowercased short name, used in /linea/[slug]. */
  slug: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: LineTextColor;
};

export type Stop = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Routes serving the stop, sorted by short name. */
  routeIds: string[];
};

export type RoutePattern = {
  routeId: string;
  directionId: DirectionId;
  headsign: string;
  /** Most frequent ordered stop sequence for the route and direction. */
  stopIds: string[];
  /** Most frequent shape among the trips of that sequence; null when none has one. */
  shapeId: string | null;
};

/** shape_id → path as [lon, lat] points (GeoJSON order), only for shapes used by some trip. */
export type Shapes = Record<string, [number, number][]>;

export type ScheduledTrip = {
  routeId: string;
  serviceId: string;
  directionId: DirectionId;
  headsign: string;
  /** Index into Schedule.stopSequences. */
  sequence: number;
  /** shape_id of the trip; null when it has none. */
  shapeId: string | null;
  /** times[i]: seconds since the start of the service day at stopSequences[sequence][i] (stop_sequence i + 1). */
  times: number[];
};

/** Server-only index of every trip, used to turn GTFS-RT updates into stop arrivals. */
export type Schedule = {
  /** service_id → service dates (YYYYMMDD, sorted). */
  services: Record<string, string[]>;
  /** Distinct ordered stop lists; trips point to one by index. */
  stopSequences: string[][];
  /** trip_id → trip. */
  trips: Record<string, ScheduledTrip>;
};

/** A distinct (stop sequence, shape) pair of the schedule, with each stop placed on the shape. */
export type TripPath = {
  /** Index into Schedule.stopSequences. */
  sequence: number;
  shapeId: string;
  /** Meters along the shape of each stop of the sequence, non-decreasing. */
  stopDistances: number[];
};

export type GtfsData = {
  meta: GtfsMeta;
  routes: Route[];
  stops: Stop[];
  patterns: RoutePattern[];
  shapes: Shapes;
  /** Sorted by sequence, then shape id. */
  paths: TripPath[];
  schedule: Schedule;
};

const isoDay = z.iso.date();

export const gtfsMetaSchema = z.strictObject({
  feedVersion: nonEmpty,
  sourceFileId: z.number().int().nonnegative(),
  // The NAP may return local times without an offset.
  sourceUpdatedAt: z.iso.datetime({ offset: true, local: true }),
  serviceStart: isoDay,
  serviceEnd: isoDay,
  builtAt: z.iso.datetime({ offset: true }),
}) satisfies z.ZodType<GtfsMeta>;

export const routeSchema = z.strictObject({
  id: nonEmpty,
  slug: z.string().regex(/^[a-z0-9]+$/),
  shortName: nonEmpty,
  longName: nonEmpty,
  color: z.string().regex(/^#[0-9A-F]{6}$/),
  textColor: z.enum(['#000000', '#FFFFFF']),
}) satisfies z.ZodType<Route>;

export const stopSchema = z.strictObject({
  id: nonEmpty,
  name: nonEmpty,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  routeIds: z.array(nonEmpty),
}) satisfies z.ZodType<Stop>;

export const routePatternSchema = z.strictObject({
  routeId: nonEmpty,
  directionId: z.union([z.literal(0), z.literal(1)]),
  headsign: nonEmpty,
  stopIds: z.array(nonEmpty).min(2),
  shapeId: nonEmpty.nullable(),
}) satisfies z.ZodType<RoutePattern>;

const lonLatSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const shapesSchema = z.record(
  nonEmpty,
  z.array(lonLatSchema).min(2),
) satisfies z.ZodType<Shapes>;

export const scheduledTripSchema = z.object({
  routeId: nonEmpty,
  serviceId: nonEmpty,
  directionId: z.union([z.literal(0), z.literal(1)]),
  headsign: z.string(),
  sequence: z.number().int().nonnegative(),
  shapeId: nonEmpty.nullable(),
  times: z.array(z.number().int().nonnegative()).min(1),
}) satisfies z.ZodType<ScheduledTrip>;

export const tripPathSchema = z.strictObject({
  sequence: z.number().int().nonnegative(),
  shapeId: nonEmpty,
  stopDistances: z.array(z.number().nonnegative()).min(1),
}) satisfies z.ZodType<TripPath>;

export const pathsSchema = z.array(tripPathSchema);

export const scheduleSchema = z
  .object({
    services: z.record(nonEmpty, z.array(gtfsDate)),
    stopSequences: z.array(z.array(nonEmpty).min(1)),
    trips: z.record(nonEmpty, scheduledTripSchema),
  })
  .superRefine((schedule, context) => {
    for (const [tripId, trip] of Object.entries(schedule.trips)) {
      const stopIds = schedule.stopSequences[trip.sequence];
      if (stopIds?.length !== trip.times.length) {
        context.addIssue({
          code: 'custom',
          message: `Trip ${tripId}: times do not match its stops`,
        });
      }
      if (!Object.hasOwn(schedule.services, trip.serviceId)) {
        context.addIssue({ code: 'custom', message: `Trip ${tripId}: unknown service` });
      }
    }
  }) satisfies z.ZodType<Schedule>;

export const routesSchema = z.array(routeSchema);
export const stopsSchema = z.array(stopSchema);
export const patternsSchema = z.array(routePatternSchema);
