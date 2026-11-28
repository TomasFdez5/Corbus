export const NEARBY_LIMIT = 5;
export const NEARBY_MAX_DISTANCE_METERS = 1000;
export const WALKING_SPEED_METERS_PER_SECOND = 1.2; // ~4.3 km/h
export const WALKING_ROUTE_FACTOR = 1.3; // streets are longer than the straight line
export const MAX_WALKING_DISTANCE_METERS = 2000;
const EARTH_RADIUS_METERS = 6_371_000;
const METERS_PER_KILOMETER = 1000;
// Coarser than GPS accuracy on a phone, so the figure does not suggest false precision.
const METERS_ROUNDING = 10;

export type LatLon = { lat: number; lon: number };

export type NearbyStop<T> = { stop: T; distanceMeters: number };

/** Great-circle distance in meters (haversine formula). */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/** Stops within `maxDistanceMeters` of `position`, closest first. */
export function nearestStops<T extends LatLon>(
  stops: readonly T[],
  position: LatLon,
  {
    limit = NEARBY_LIMIT,
    maxDistanceMeters = NEARBY_MAX_DISTANCE_METERS,
  }: { limit?: number; maxDistanceMeters?: number } = {},
): NearbyStop<T>[] {
  return stops
    .map((stop) => ({ stop, distanceMeters: distanceMeters(position, stop) }))
    .filter((nearby) => nearby.distanceMeters <= maxDistanceMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

/** Walking time to cover a straight-line distance through streets. */
export function walkingSeconds(distanceMeters: number): number {
  return (distanceMeters * WALKING_ROUTE_FACTOR) / WALKING_SPEED_METERS_PER_SECOND;
}

const metersFormat = new Intl.NumberFormat('es-ES', {
  style: 'unit',
  unit: 'meter',
  maximumFractionDigits: 0,
});
const kilometersFormat = new Intl.NumberFormat('es-ES', {
  style: 'unit',
  unit: 'kilometer',
  maximumFractionDigits: 1,
});

/** "120 m" below a kilometer, "1,2 km" from there on. */
export function formatDistance(meters: number): string {
  const rounded = Math.round(meters / METERS_ROUNDING) * METERS_ROUNDING;
  return rounded < METERS_PER_KILOMETER
    ? metersFormat.format(rounded)
    : kilometersFormat.format(rounded / METERS_PER_KILOMETER);
}
