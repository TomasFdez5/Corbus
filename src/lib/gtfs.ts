// Typed access to the generated GTFS JSON. Validated once at module load (build time).
import metaJson from '@/data/gtfs/meta.json';
import routesJson from '@/data/gtfs/routes.json';
import stopsJson from '@/data/gtfs/stops.json';
import {
  gtfsMetaSchema,
  routesSchema,
  stopsSchema,
  type GtfsMeta,
  type Route,
  type Stop,
} from '@/domain/gtfs/schema';

const meta: GtfsMeta = gtfsMetaSchema.parse(metaJson);
const routes: readonly Route[] = routesSchema.parse(routesJson);
const stops: readonly Stop[] = stopsSchema.parse(stopsJson);

const stopsById = new Map(stops.map((stop) => [stop.id, stop]));

export function getMeta(): GtfsMeta {
  return meta;
}

export function getRoutes(): readonly Route[] {
  return routes;
}

export function getStops(): readonly Stop[] {
  return stops;
}

export function getStop(id: string): Stop | undefined {
  return stopsById.get(id);
}
