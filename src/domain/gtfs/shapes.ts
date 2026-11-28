import type { ShapeRow, Shapes } from './schema.ts';

// 5 decimals of a degree are ~1 m: finer than the drawn line, and much smaller JSON.
const COORDINATE_DECIMALS = 5;

/**
 * Paths of the given shapes as [lon, lat] points sorted by shape_pt_sequence, rounded to ~1 m and
 * without consecutive repeated points. Shapes not in `shapeIds` are left out.
 * @returns {Shapes} Keys inserted in sorted order, so output is stable.
 */
export function buildShapes(rows: readonly ShapeRow[], shapeIds: ReadonlySet<string>): Shapes {
  const byShape = new Map<string, ShapeRow[]>();
  for (const row of rows) {
    if (!shapeIds.has(row.shape_id)) continue;
    const list = byShape.get(row.shape_id) ?? [];
    list.push(row);
    byShape.set(row.shape_id, list);
  }

  const shapes: Shapes = {};
  for (const shapeId of [...byShape.keys()].sort()) {
    const points: [number, number][] = [];
    const sorted = (byShape.get(shapeId) ?? []).sort(
      (a, b) => a.shape_pt_sequence - b.shape_pt_sequence,
    );
    for (const row of sorted) {
      const point: [number, number] = [round(row.shape_pt_lon), round(row.shape_pt_lat)];
      const last = points.at(-1);
      if (last?.[0] !== point[0] || last[1] !== point[1]) points.push(point);
    }
    shapes[shapeId] = points;
  }
  return shapes;
}

function round(value: number): number {
  return Number(value.toFixed(COORDINATE_DECIMALS));
}
