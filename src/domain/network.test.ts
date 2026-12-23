import { describe, expect, it } from 'vitest';

import type { Route, Schedule, Stop } from './gtfs/schema.ts';
import {
  buildDayData,
  buildNetworkData,
  decodeDay,
  decodeNetwork,
  routeById,
  stopDestinations,
  stopsByIds,
} from './network.ts';

const route = (id: string): Route => ({
  id,
  slug: id.toLowerCase(),
  shortName: id,
  longName: `Línea ${id}`,
  color: '#DF0B18',
  textColor: '#FFFFFF',
});
const stop = (id: string, lat: number, routeIds: string[]): Stop => ({
  id,
  name: `Parada ${id}`,
  lat,
  lon: -4.781234567,
  routeIds,
});

const routes = [route('02'), route('C2')];
const stops = [stop('1', 37.88, ['02']), stop('2', 37.881, ['02', 'C2']), stop('3', 37.882, [])];
const schedule: Schedule = {
  services: { WEEKDAY: ['20261123', '20261124'], SATURDAY: ['20261121'] },
  stopSequences: [
    ['1', '2'],
    ['2', '3'],
  ],
  trips: {
    late: trip('02', 'WEEKDAY', 0, 'S1', [hm(23, 50), hm(24, 5)]),
    early: trip('02', 'WEEKDAY', 0, 'S1', [hm(7, 0), hm(7, 15)]),
    sameShape: trip('C2', 'WEEKDAY', 0, 'S1', [hm(8, 0), hm(8, 15)]),
    noShape: trip('C2', 'WEEKDAY', 1, null, [hm(9, 0), hm(9, 5)]),
    saturday: trip('C2', 'SATURDAY', 1, 'S2', [hm(9, 0), hm(9, 5)]),
  },
};
const paths = [
  { sequence: 0, shapeId: 'S1', stopDistances: [0, 120] },
  { sequence: 1, shapeId: 'S2', stopDistances: [0, 80] },
];

function hm(hours: number, minutes: number): number {
  return hours * 3600 + minutes * 60;
}

function trip(
  routeId: string,
  serviceId: string,
  sequence: number,
  shapeId: string | null,
  times: number[],
) {
  return {
    routeId,
    serviceId,
    directionId: 0 as const,
    headsign: 'Centro',
    sequence,
    shapeId,
    times,
  };
}

describe('buildNetworkData / decodeNetwork', () => {
  const data = buildNetworkData({
    version: 'v1',
    serviceStart: '2026-11-21',
    serviceEnd: '2026-12-31',
    routes,
    stops,
    schedule,
    shapes: {
      S1: [
        [-4.78, 37.88],
        [-4.78, 37.881],
      ],
    },
    paths,
  });

  it('stores stops and sequences by index and rounds coordinates', () => {
    expect(data.serviceEnd).toBe('20261231');
    expect(data.stops[1]).toEqual(['2', 'Parada 2', 37.881, -4.78123, [0, 1], ['Centro']]);
    expect(data.sequences).toEqual([
      [0, 1],
      [1, 2],
    ]);
    expect(data.shapes.S1).toEqual([-4.78, 37.88, -4.78, 37.881]);
    // S2 is not in the shapes, so C2 only keeps S1.
    expect(data.routeShapes).toEqual([['S1'], ['S1']]);
  });

  it('decodes back into routes, stops, shapes with distances and paths with their stops', () => {
    const network = decodeNetwork(data);
    expect(network.routes[1]).toMatchObject({
      index: 1,
      id: 'C2',
      slug: 'c2',
      color: '#DF0B18',
      shapes: ['S1'],
    });
    expect(network.stops[2]).toMatchObject({ index: 2, id: '3', routes: [], towards: [] });
    expect(network.shapes.get('S1')?.distances[1]).toBeCloseTo(110.54, 1);
    expect(network.paths[1]).toEqual({ stops: [1, 2], shapeId: 'S2', stopDistances: [0, 80] });
  });

  it('keeps each route direction with its stops, headsign and frequencies', () => {
    const network = decodeNetwork(data);
    // 02 runs direction 0 on sequence 0 (stops 1 → 2) on weekdays only, at 7:00 and 23:50.
    expect(network.routes[0]?.directions).toEqual([
      {
        direction: 0,
        stops: [0, 1],
        headsign: 'Centro',
        frequencies: [
          { first: hm(7, 0), last: hm(23, 50), gapMin: hm(16, 50), gapMax: hm(16, 50) },
          null,
          null,
        ],
      },
    ]);
  });

  it('finds stops (in the order asked, skipping unknown ids) and routes by id', () => {
    const network = decodeNetwork(data);
    expect(stopsByIds(network.stops, ['3', '9', '1']).map((stop) => stop.id)).toEqual(['3', '1']);
    expect(routeById(network.routes, 'C2')?.slug).toBe('c2');
    expect(routeById(network.routes, 'X')).toBeUndefined();
  });

  it('fails on a sequence with an unknown stop', () => {
    expect(() =>
      buildNetworkData({
        version: 'v1',
        serviceStart: '2026-11-21',
        serviceEnd: '2026-12-31',
        routes,
        stops,
        schedule: { services: {}, stopSequences: [['9']], trips: {} },
        shapes: {},
        paths: [],
      }),
    ).toThrow(/stop 9/);
  });
});

describe('stopDestinations', () => {
  const withHeadsign = (sequence: number, headsign: string) => ({
    ...trip('02', 'WEEKDAY', sequence, null, [0, 60, 120]),
    headsign,
  });

  it('keeps the two most common destinations, most frequent first, then by name', () => {
    const towards = stopDestinations({
      stopSequences: [
        ['A', 'B', 'C'],
        ['C', 'B', 'A'],
      ],
      trips: {
        t1: withHeadsign(0, 'Sector Sur'),
        t2: withHeadsign(0, 'Sector Sur'),
        t3: withHeadsign(0, 'Fátima'),
        t4: withHeadsign(0, 'Albaida'),
        t5: withHeadsign(1, 'Naranjo'),
      },
    });
    expect(towards.get('A')).toEqual(['Sector Sur', 'Albaida']);
    expect(towards.get('B')).toEqual(['Sector Sur', 'Albaida']);
    expect(towards.get('C')).toEqual(['Naranjo']);
  });

  it('leaves out the last stop of each trip and empty headsigns', () => {
    const towards = stopDestinations({
      stopSequences: [['A', 'B']],
      trips: { t1: withHeadsign(0, 'Centro'), t2: withHeadsign(0, ' ') },
    });
    expect(towards.get('A')).toEqual(['Centro']);
    expect(towards.has('B')).toBe(false);
  });
});

describe('buildDayData / decodeDay', () => {
  const day = buildDayData({ version: 'v1', date: '20261123', schedule, routes, paths });

  it('keeps the trips running that day, sorted by first time, with shared templates', () => {
    expect(day.trips.map(([id]) => id)).toEqual(['early', 'sameShape', 'noShape', 'late']);
    expect(day.templates).toEqual([
      [0, 900],
      [0, 300],
    ]);
    expect(day.headsigns).toEqual(['Centro']);
  });

  it('links each trip to the path of its sequence and shape, -1 without one', () => {
    expect(day.trips.map(([, , , , path]) => path)).toEqual([0, 0, -1, 0]);
  });

  it('decodes trips with their stops and service-day times, past 24:00 included', () => {
    const decoded = decodeDay(
      day,
      decodeNetwork(
        buildNetworkData({
          version: 'v1',
          serviceStart: '2026-11-21',
          serviceEnd: '2026-12-31',
          routes,
          stops,
          schedule,
          shapes: {},
          paths: [],
        }),
      ),
    );
    expect(decoded.tripsById.get('late')).toEqual({
      id: 'late',
      route: 0,
      direction: 0,
      stops: [0, 1],
      path: 0,
      headsign: 'Centro',
      times: [hm(23, 50), hm(24, 5)],
    });
    expect(decoded.tripsById.get('noShape')?.path).toBeNull();
  });

  it('rejects a day built with another version of the network', () => {
    expect(() => decodeDay(day, { version: 'v2', sequences: [] })).toThrow('version v1, not v2');
  });

  it('is empty on a day without service', () => {
    expect(
      buildDayData({ version: 'v1', date: '20261122', schedule, routes, paths }).trips,
    ).toEqual([]);
  });
});
