import { describe, expect, it } from 'vitest';

import { buildShapes } from './shapes.ts';

const row = (shapeId: string, sequence: number, lat: number, lon: number) => ({
  shape_id: shapeId,
  shape_pt_lat: lat,
  shape_pt_lon: lon,
  shape_pt_sequence: sequence,
});

describe('buildShapes', () => {
  it('sorts points by sequence and returns [lon, lat] pairs', () => {
    const rows = [row('183', 7323, 37.885, -4.778), row('183', 7322, 37.884, -4.777)];
    expect(buildShapes(rows, new Set(['183']))).toEqual({
      '183': [
        [-4.777, 37.884],
        [-4.778, 37.885],
      ],
    });
  });

  it('rounds to 5 decimals and drops consecutive repeated points', () => {
    // Rows 1 and 2 are less than a meter apart; row 4 returns to row 1 and is kept.
    const rows = [
      row('S', 1, 37.8845174146627, -4.7787789374689),
      row('S', 2, 37.884517847, -4.778779),
      row('S', 3, 37.8845181632394, -4.77875016601401),
      row('S', 4, 37.8845174146627, -4.7787789374689),
    ];
    expect(buildShapes(rows, new Set(['S']))).toEqual({
      S: [
        [-4.77878, 37.88452],
        [-4.77875, 37.88452],
        [-4.77878, 37.88452],
      ],
    });
  });

  it('keeps only the requested shapes, with keys in a stable order', () => {
    const rows = [row('b', 1, 1, 1), row('b', 2, 2, 2), row('a', 1, 1, 1), row('x', 1, 3, 3)];
    const shapes = buildShapes(rows, new Set(['b', 'a', 'missing']));
    expect(Object.keys(shapes)).toEqual(['a', 'b']);
  });
});
