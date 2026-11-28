import { cumulativeDistances, stopDistances } from '../pathGeometry.ts';
import type { Schedule, Shapes, Stop, TripPath } from './schema.ts';

/**
 * One path per distinct (stop sequence, shape) pair used by a trip, with each stop placed on the
 * shape, so the browser can move buses along it without projecting stops itself.
 * Trips without a shape, or with an unknown one, get no path.
 * @returns {TripPath[]} Sorted by sequence, then shape id.
 */
export function buildPaths(
  schedule: Pick<Schedule, 'stopSequences' | 'trips'>,
  shapes: Shapes,
  stops: readonly Pick<Stop, 'id' | 'lat' | 'lon'>[],
): TripPath[] {
  const stopsById = new Map(stops.map((stop) => [stop.id, stop]));
  const pairs = new Map<string, { sequence: number; shapeId: string }>();
  for (const { sequence, shapeId } of Object.values(schedule.trips)) {
    if (shapeId === null || !Object.hasOwn(shapes, shapeId)) continue;
    pairs.set(`${String(sequence)}\u0000${shapeId}`, { sequence, shapeId });
  }

  const distancesByShape = new Map<string, number[]>();
  return [...pairs.values()]
    .sort((a, b) => a.sequence - b.sequence || compareStrings(a.shapeId, b.shapeId))
    .map(({ sequence, shapeId }) => {
      const shape = shapes[shapeId] ?? [];
      const distances = distancesByShape.get(shapeId) ?? cumulativeDistances(shape);
      distancesByShape.set(shapeId, distances);
      const points = (schedule.stopSequences[sequence] ?? []).map((stopId): [number, number] => {
        const stop = stopsById.get(stopId);
        if (!stop) throw new Error(`Stop sequence ${String(sequence)} references stop ${stopId}`);
        return [stop.lon, stop.lat];
      });
      return { sequence, shapeId, stopDistances: stopDistances(shape, distances, points) };
    });
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
