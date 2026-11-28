import { describe, expect, it } from 'vitest';

import {
  accessStops,
  planTrip,
  transferNeighbours,
  type PlannerStop,
  type PlannerTrip,
} from './planner.ts';

// Stops ~1.1 km apart going north, then east: 0 → 1 → 2 → 3 → 4.
const stops: PlannerStop[] = [
  { index: 0, lat: 37.86, lon: -4.8 },
  { index: 1, lat: 37.87, lon: -4.8 },
  { index: 2, lat: 37.88, lon: -4.8 },
  { index: 3, lat: 37.88, lon: -4.79 },
  { index: 4, lat: 37.88, lon: -4.78 },
  // Across the street from stop 2, to transfer on foot.
  { index: 5, lat: 37.8803, lon: -4.8 },
];
const NOW = 1_800_000_000;

const trip = (overrides: Partial<PlannerTrip>): PlannerTrip => ({
  id: 'L1',
  route: 0,
  direction: 0,
  headsign: 'Norte',
  stops: [0, 1, 2],
  times: [NOW + 300, NOW + 600, NOW + 900],
  path: null,
  ...overrides,
});
const north = trip({});
const east = trip({
  id: 'L2',
  route: 1,
  headsign: 'Este',
  stops: [5, 3, 4],
  times: [NOW + 1100, NOW + 1400, NOW + 1700],
});
const neighbours = transferNeighbours(stops);
const A = { lat: 37.8601, lon: -4.8 };

describe('accessStops', () => {
  it('lists stops within walking radius with their walking time', () => {
    const access = accessStops(stops, A);
    expect([...access.keys()]).toEqual([0]);
    expect(access.get(0)).toBeGreaterThan(0);
  });

  it('falls back to the nearest stop when none is in the radius, if close enough', () => {
    expect([...accessStops(stops, { lat: 37.85, lon: -4.8 }).keys()]).toEqual([0]);
    expect(accessStops(stops, { lat: 37.7, lon: -4.8 }).size).toBe(0);
  });
});

describe('transferNeighbours', () => {
  it('links stops within the transfer radius, including the stop itself', () => {
    expect([...(neighbours.get(2)?.keys() ?? [])].sort()).toEqual([2, 5]);
    expect(neighbours.get(2)?.get(2)).toBe(0);
  });
});

describe('planTrip', () => {
  it('finds a direct bus, leaving in time to reach the stop', () => {
    const [option] = planTrip({
      from: A,
      to: { lat: 37.8801, lon: -4.8 },
      now: NOW,
      stops,
      trips: [north],
      neighbours,
    });
    expect(option?.transfers).toBe(0);
    expect(option?.legs.map((leg) => leg.kind)).toEqual(['bus']);
    expect(option?.arrive).toBeGreaterThan(NOW + 900);
    expect(option?.leave).toBeLessThan(NOW + 300);
  });

  it('transfers on foot to another line when there is no direct bus', () => {
    const to = { lat: 37.8801, lon: -4.7801 };
    const options = planTrip({ from: A, to, now: NOW, stops, trips: [north, east], neighbours });
    const [option] = options;
    expect(option?.transfers).toBe(1);
    expect(option?.legs.map((leg) => (leg.kind === 'bus' ? leg.trip.id : 'walk'))).toEqual([
      'L1',
      'walk',
      'L2',
    ]);
  });

  it('skips buses that leave before the rider can reach the stop', () => {
    const early = trip({ times: [NOW + 5, NOW + 600, NOW + 900] });
    const to = { lat: 37.8801, lon: -4.8 };
    expect(planTrip({ from: A, to, now: NOW, stops, trips: [early], neighbours })).toEqual([]);
  });

  it('does not offer a transfer that is not clearly faster than going direct', () => {
    const to = { lat: 37.8801, lon: -4.7801 };
    const slowDirect = trip({
      id: 'D',
      route: 2,
      stops: [0, 4],
      times: [NOW + 300, NOW + 1900],
    });
    const options = planTrip({
      from: A,
      to,
      now: NOW,
      stops,
      trips: [north, east, slowDirect],
      neighbours,
    });
    expect(options.map((option) => option.transfers)).toEqual([0]);
  });

  it('suggests walking when B is close', () => {
    const [option] = planTrip({
      from: A,
      to: { lat: 37.865, lon: -4.8 },
      now: NOW,
      stops,
      trips: [],
      neighbours,
    });
    expect(option?.legs.map((leg) => leg.kind)).toEqual(['walk']);
  });
});
