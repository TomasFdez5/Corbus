// Geometry along a route path. Paths are [lon, lat] points (GeoJSON order); distances are meters
// along the path. At city scale an equirectangular projection is accurate to well under a meter.

export type LonLat = readonly [number, number];

const METERS_PER_DEGREE_LAT = 110_540;
const METERS_PER_DEGREE_LON_AT_EQUATOR = 111_320;

/** Meters per degree of longitude and latitude around a latitude. */
function scale(lat: number): { kx: number; ky: number } {
  return {
    kx: METERS_PER_DEGREE_LON_AT_EQUATOR * Math.cos((lat * Math.PI) / 180),
    ky: METERS_PER_DEGREE_LAT,
  };
}

/** Cumulative distance in meters at each point; the first is 0. */
export function cumulativeDistances(path: readonly LonLat[]): number[] {
  const distances: number[] = [];
  let total = 0;
  for (let index = 0; index < path.length; index++) {
    const previous = path[index - 1];
    const point = path[index];
    if (previous && point) {
      const { kx, ky } = scale(point[1]);
      total += Math.hypot((point[0] - previous[0]) * kx, (point[1] - previous[1]) * ky);
    }
    distances.push(total);
  }
  return distances;
}

export type Projection = {
  /** Meters along the path of the closest point. */
  distance: number;
  /** Meters from the point to the path. */
  offset: number;
};

/**
 * Closest point of the path to `point`, searching only between `fromDistance` and `toDistance`
 * (both inclusive), so stops of a loop can be matched in order.
 * @returns {Projection | null} null when the path has fewer than two points.
 */
export function projectOnPath(
  path: readonly LonLat[],
  distances: readonly number[],
  point: LonLat,
  fromDistance = 0,
  toDistance = Number.POSITIVE_INFINITY,
): Projection | null {
  let best: Projection | null = null;
  for (let index = 1; index < path.length; index++) {
    const projection = projectOnSegment(path, distances, index, point, fromDistance, toDistance);
    if (projection && (!best || projection.offset < best.offset)) best = projection;
  }
  return best;
}

/** Closest point of segment index-1 → index to `point`, within [from, to] along the path. */
function projectOnSegment(
  path: readonly LonLat[],
  distances: readonly number[],
  index: number,
  point: LonLat,
  from: number,
  to: number,
): Projection | null {
  const a = path[index - 1];
  const b = path[index];
  const startDistance = distances[index - 1] ?? 0;
  const endDistance = distances[index] ?? 0;
  if (!a || !b || endDistance < from || startDistance > to) return null;
  const { kx, ky } = scale(point[1]);
  const dx = (b[0] - a[0]) * kx;
  const dy = (b[1] - a[1]) * ky;
  const px = (point[0] - a[0]) * kx;
  const py = (point[1] - a[1]) * ky;
  const length = endDistance - startDistance;
  const lengthSquared = dx * dx + dy * dy;
  let t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / lengthSquared));
  // Keep the projection inside [from, to] when the window cuts the segment.
  if (length > 0) {
    t = Math.min(Math.max(t, (from - startDistance) / length), (to - startDistance) / length);
    t = Math.min(1, Math.max(0, t));
  }
  return {
    distance: startDistance + t * length,
    offset: Math.hypot(px - t * dx, py - t * dy),
  };
}

/** Point at `distance` meters along the path, clamped to its ends. */
export function pointAt(
  path: readonly LonLat[],
  distances: readonly number[],
  distance: number,
): LonLat {
  const first = path[0] ?? [0, 0];
  if (distance <= 0 || path.length < 2) return first;
  let low = 0;
  let high = distances.length - 1;
  if (distance >= (distances[high] ?? 0)) return path[high] ?? first;
  // Binary search for the segment that contains the distance.
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((distances[middle] ?? 0) <= distance) low = middle;
    else high = middle;
  }
  const a = path[low] ?? first;
  const b = path[high] ?? first;
  const start = distances[low] ?? 0;
  const length = (distances[high] ?? 0) - start;
  const t = length === 0 ? 0 : (distance - start) / length;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** Part of the path between two distances, as points. */
export function slicePath(
  path: readonly LonLat[],
  distances: readonly number[],
  from: number,
  to: number,
): LonLat[] {
  if (to <= from) return [];
  const points: LonLat[] = [pointAt(path, distances, from)];
  for (let index = 0; index < path.length; index++) {
    const distance = distances[index] ?? 0;
    const point = path[index];
    if (point && distance > from && distance < to) points.push(point);
  }
  points.push(pointAt(path, distances, to));
  return points;
}

// A stop this close to the path is on it; GTFS stops sit on the kerb, a few meters away.
const STOP_MATCH_METERS = 40;

/**
 * Distance along the path of each stop, in order. Each stop takes the first pass of the path near
 * it after the previous stop, so loops and paths that pass a stop twice keep the stop order;
 * a stop far from the path falls back to its closest point after the previous stop.
 * @returns {number[]} Rounded meters, non-decreasing.
 */
export function stopDistances(
  path: readonly LonLat[],
  distances: readonly number[],
  stops: readonly LonLat[],
): number[] {
  const result: number[] = [];
  let from = 0;
  for (const stop of stops) {
    const projection = firstNearPass(path, distances, stop, from) ??
      projectOnPath(path, distances, stop, from) ?? { distance: from, offset: 0 };
    from = projection.distance;
    result.push(Math.round(projection.distance));
  }
  return result;
}

function firstNearPass(
  path: readonly LonLat[],
  distances: readonly number[],
  point: LonLat,
  from: number,
): Projection | null {
  let best: Projection | null = null;
  for (let index = 1; index < path.length; index++) {
    if ((distances[index] ?? 0) < from) continue;
    const projection = projectOnSegment(
      path,
      distances,
      index,
      point,
      from,
      Number.POSITIVE_INFINITY,
    );
    const near = projection !== null && projection.offset <= STOP_MATCH_METERS;
    if (near && (!best || projection.offset < best.offset)) best = projection;
    // The first near pass is over once the path moves away again.
    if (best && !near) return best;
  }
  return best;
}
