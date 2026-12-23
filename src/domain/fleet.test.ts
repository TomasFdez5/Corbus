import { describe, expect, it } from 'vitest';

import {
  busNextStop,
  delayAt,
  ingestVehicles,
  liveBuses,
  plannerTrips,
  scheduledBuses,
  tripBus,
  type BusView,
  type FleetContext,
} from './fleet.ts';
import { decodeNetwork, type Trip } from './network.ts';
import type { LiveVehicle } from './vehicles.ts';

// One straight north-bound path of ~2.2 km with three stops, on line 02.
const network = decodeNetwork({
  version: 'v1',
  serviceStart: '20261121',
  serviceEnd: '20261231',
  routes: [['2', '02', '02', 'Fátima - Ciudad Sanitaria', '#DF0B18', '#FFFFFF']],
  stops: [
    ['1', 'Sur', 37.86, -4.8, [0], []],
    ['2', 'Centro', 37.87, -4.8, [0], []],
    ['3', 'Norte', 37.88, -4.8, [0], []],
  ],
  sequences: [[0, 1, 2]],
  shapes: { S: [-4.8, 37.86, -4.8, 37.88] },
  paths: [[0, 'S', [0, 1105, 2211]]],
  routeShapes: [['S']],
  lineDirections: [],
});
const DAY_START = 1_800_000_000;
const trip: Trip = {
  id: 'T1',
  route: 0,
  direction: 0,
  stops: [0, 1, 2],
  path: 0,
  headsign: 'Norte',
  times: [36_000, 36_300, 36_600],
};
const context: FleetContext = {
  network,
  days: [
    {
      date: '20261121',
      start: DAY_START,
      schedule: { date: '20261121', trips: [trip], tripsById: new Map([['T1', trip]]) },
    },
  ],
};
const at = (seconds: number) => DAY_START + seconds;
const vehicle = (overrides: Partial<LiveVehicle>): LiveVehicle => ({
  id: '62',
  tripId: 'T1',
  routeId: '2',
  lat: 37.87,
  lon: -4.8001,
  timestamp: at(36_360),
  speed: 5,
  occupancy: null,
  plate: null,
  ...overrides,
});

describe('scheduledBuses', () => {
  it('places running trips where their schedule says', () => {
    const [bus] = scheduledBuses(context, at(36_150));
    expect(bus?.live).toBe(false);
    expect(bus?.distance).toBeCloseTo(552.5, 1);
    expect(bus?.position[1]).toBeCloseTo(37.865, 3);
    expect(scheduledBuses(context, at(35_000))).toEqual([]);
  });
});

describe('ingestVehicles and liveBuses', () => {
  it('projects the reading on the path and reports the delay', () => {
    const trackers = ingestVehicles(new Map(), [vehicle({})], context, at(36_360));
    expect(trackers.get('62')?.readingDistance).toBeCloseTo(1105, -1);
    const [bus] = liveBuses(trackers, [vehicle({})], context, at(36_360));
    expect(bus?.live).toBe(true);
    // Scheduled at the middle stop at 36 300; seen there at 36 360.
    expect(bus?.delay).toBeCloseTo(60, -1);
    expect(bus && busNextStop(bus, network)).toBe(2);
  });

  it('matches a bus waiting at the start of a loop to the start, not the end', () => {
    const loopNetwork = decodeNetwork({
      version: 'v1',
      serviceStart: '20261121',
      serviceEnd: '20261231',
      routes: [['18', 'c2', 'C2', 'Tendillas - Tendillas', '#F09271', '#000000']],
      stops: [
        ['1', 'Tendillas', 37.86, -4.8, [0], []],
        ['2', 'Norte', 37.88, -4.8, [0], []],
        ['3', 'Tendillas', 37.86, -4.8, [0], []],
      ],
      sequences: [[0, 1, 2]],
      // Out 2.2 km north and back to the start.
      shapes: { L: [-4.8, 37.86, -4.8, 37.88, -4.7999, 37.86] },
      paths: [[0, 'L', [0, 2211, 4422]]],
      routeShapes: [['L']],
      lineDirections: [],
    });
    const loop: Trip = { ...trip, id: 'L1', route: 0 };
    const loopContext: FleetContext = {
      network: loopNetwork,
      days: [
        {
          date: '20261121',
          start: DAY_START,
          schedule: { date: '20261121', trips: [loop], tripsById: new Map([['L1', loop]]) },
        },
      ],
    };
    // Seen at the start a minute before departure, a few meters nearer the returning leg.
    const waiting = vehicle({ tripId: 'L1', lat: 37.86, lon: -4.79993, timestamp: at(35_940) });
    const trackers = ingestVehicles(new Map(), [waiting], loopContext, at(35_940));
    expect(trackers.get('62')?.readingDistance).toBeLessThan(50);
  });

  it('draws a bus with an unknown trip at its raw position', () => {
    const unknown = vehicle({ tripId: 'X' });
    const trackers = ingestVehicles(new Map(), [unknown], context, at(36_360));
    expect(trackers.size).toBe(0);
    const [bus] = liveBuses(trackers, [unknown], context, at(36_360));
    expect(bus).toMatchObject({ trip: null, distance: null, position: [-4.8001, 37.87] });
  });

  it('skips buses of routes missing from the network', () => {
    expect(liveBuses(new Map(), [vehicle({ routeId: '99' })], context, at(36_360))).toEqual([]);
  });
});

describe('delayAt', () => {
  it('counts a bus waiting early at its first stop as on time', () => {
    expect(
      delayAt(trip, network.paths[0] ?? { stopDistances: [] }, DAY_START, 10, at(35_900)),
    ).toBe(0);
    expect(
      delayAt(trip, network.paths[0] ?? { stopDistances: [] }, DAY_START, 1105, at(36_200)),
    ).toBe(-100);
  });
});

describe('tripBus', () => {
  const bus = (key: string, live: boolean): BusView => ({
    key,
    route: 0,
    position: [-4.8, 37.87],
    live,
    trip,
    dayStart: DAY_START,
    distance: 0,
    delay: null,
    vehicle: null,
  });

  it('prefers the live bus of the trip', () => {
    expect(tripBus([bus('T1', false), bus('62', true)], 'T1')?.key).toBe('62');
  });

  it('falls back to the scheduled bus unless only live ones count', () => {
    expect(tripBus([bus('T1', false)], 'T1')?.key).toBe('T1');
    expect(tripBus([bus('T1', false)], 'T1', true)).toBeUndefined();
    expect(tripBus([bus('62', true)], 'T9')).toBeUndefined();
  });
});

describe('plannerTrips', () => {
  it('turns scheduled trips into epoch times', () => {
    expect(plannerTrips(context.days)).toEqual([
      {
        id: 'T1',
        route: 0,
        direction: 0,
        headsign: 'Norte',
        stops: [0, 1, 2],
        times: [at(36_000), at(36_300), at(36_600)],
        path: 0,
      },
    ]);
  });
});
