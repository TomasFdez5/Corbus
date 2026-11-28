import { describe, expect, it } from 'vitest';

import {
  cumulativeDistances,
  pointAt,
  projectOnPath,
  slicePath,
  stopDistances,
  type LonLat,
} from './pathGeometry.ts';

// An L-shaped path in Córdoba: ~200 m east, then ~200 m north.
const LAT = 37.88;
const EAST = 200 / (111_320 * Math.cos((LAT * Math.PI) / 180));
const NORTH = 200 / 110_540;
const A: LonLat = [-4.78, LAT];
const B: LonLat = [-4.78 + EAST, LAT];
const C: LonLat = [-4.78 + EAST, LAT + NORTH];
const PATH = [A, B, C];
const DISTANCES = cumulativeDistances(PATH);

describe('cumulativeDistances', () => {
  it('adds the length of each segment in meters', () => {
    expect(DISTANCES[0]).toBe(0);
    expect(DISTANCES[1]).toBeCloseTo(200, 6);
    expect(DISTANCES[2]).toBeCloseTo(400, 6);
  });
});

describe('projectOnPath', () => {
  it('finds the distance along the path and the offset of a nearby point', () => {
    const projection = projectOnPath(PATH, DISTANCES, [-4.78 + EAST / 2, LAT + 10 / 110_540]);
    expect(projection?.distance).toBeCloseTo(100, 0);
    expect(projection?.offset).toBeCloseTo(10, 0);
  });

  it('only searches inside the given window', () => {
    // The corner is closest overall, but the window starts after it.
    expect(projectOnPath(PATH, DISTANCES, B, 250)?.distance).toBeCloseTo(250, 6);
  });

  it('is null for a path without segments', () => {
    expect(projectOnPath([A], [0], A)).toBeNull();
  });
});

describe('pointAt', () => {
  it('interpolates inside a segment and clamps at the ends', () => {
    const middle = pointAt(PATH, DISTANCES, 300);
    expect(middle[0]).toBeCloseTo(B[0], 9);
    expect(middle[1]).toBeCloseTo(LAT + NORTH / 2, 9);
    expect(pointAt(PATH, DISTANCES, -5)).toEqual(A);
    expect(pointAt(PATH, DISTANCES, 1000)).toEqual(C);
  });
});

describe('slicePath', () => {
  it('keeps the inner vertices between two distances', () => {
    const slice = slicePath(PATH, DISTANCES, 100, 300);
    expect(slice).toHaveLength(3);
    expect(slice[1]).toEqual(B);
    expect(slicePath(PATH, DISTANCES, 300, 100)).toEqual([]);
  });
});

describe('stopDistances', () => {
  it('places stops in order along the path', () => {
    expect(stopDistances(PATH, DISTANCES, [A, B, C])).toEqual([0, 200, 400]);
  });

  it('takes the first pass of a loop for each stop, keeping the order', () => {
    // Out and back along the same street: the first stop matches the outbound leg,
    // the second (same spot) the inbound one.
    const loop = [A, B, A];
    const loopDistances = cumulativeDistances(loop);
    const middle: LonLat = [-4.78 + EAST / 2, LAT];
    expect(stopDistances(loop, loopDistances, [middle, B, middle])).toEqual([100, 200, 300]);
  });
});
