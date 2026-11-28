import { describe, expect, it } from 'vitest';

import { buildPatterns, stopRoutes } from './patterns.ts';
import type { DirectionId } from './schema.ts';

const trip = (
  tripId: string,
  routeId: string,
  directionId: DirectionId,
  headsign = 'H',
  shapeId?: string,
) => ({
  trip_id: tripId,
  route_id: routeId,
  direction_id: directionId,
  trip_headsign: headsign,
  ...(shapeId === undefined ? {} : { shape_id: shapeId }),
});

// Stop sequences are deliberately out of order and non-contiguous, as GTFS allows.
const stopTimesFor = (tripId: string, stopIds: string[]) =>
  stopIds
    .map((stopId, index) => ({ trip_id: tripId, stop_id: stopId, stop_sequence: (index + 1) * 10 }))
    .reverse();

describe('buildPatterns', () => {
  it('picks the most frequent stop sequence per route and direction', () => {
    const trips = [
      trip('a1', 'R1', 0, 'Centro'),
      trip('a2', 'R1', 0, 'Centro'),
      trip('a3', 'R1', 0, 'Short turn'),
      trip('b1', 'R1', 1, 'Barrio'),
    ];
    const stopTimes = [
      ...stopTimesFor('a1', ['1', '2', '3']),
      ...stopTimesFor('a2', ['1', '2', '3']),
      ...stopTimesFor('a3', ['1', '2']),
      ...stopTimesFor('b1', ['3', '2', '1']),
    ];

    expect(buildPatterns(trips, stopTimes)).toEqual([
      {
        routeId: 'R1',
        directionId: 0,
        headsign: 'Centro',
        stopIds: ['1', '2', '3'],
        shapeId: null,
      },
      {
        routeId: 'R1',
        directionId: 1,
        headsign: 'Barrio',
        stopIds: ['3', '2', '1'],
        shapeId: null,
      },
    ]);
  });

  it('covers routes with a single direction', () => {
    const patterns = buildPatterns([trip('t', '49', 0)], stopTimesFor('t', ['1', '2']));
    expect(patterns).toHaveLength(1);
    expect(patterns[0]?.directionId).toBe(0);
  });

  it('breaks ties by length, then lexicographically, so output is stable', () => {
    const trips = [trip('x', 'R', 0), trip('y', 'R', 0), trip('z', 'R', 0)];
    const stopTimes = [
      ...stopTimesFor('x', ['5', '6']),
      ...stopTimesFor('y', ['1', '2', '3']),
      ...stopTimesFor('z', ['1', '2', '4']),
    ];
    expect(buildPatterns(trips, stopTimes)[0]?.stopIds).toEqual(['1', '2', '3']);
    expect(buildPatterns([...trips].reverse(), [...stopTimes].reverse())[0]?.stopIds).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('ignores trips with fewer than two stops or without stop times', () => {
    const trips = [trip('one', 'R', 1), trip('none', 'R', 0)];
    expect(buildPatterns(trips, stopTimesFor('one', ['1']))).toEqual([]);
  });

  it('uses the most frequent non-empty headsign of the chosen sequence', () => {
    const trips = [trip('a', 'R', 0, ''), trip('b', 'R', 0, 'Norte'), trip('c', 'R', 0, '')];
    const stopTimes = ['a', 'b', 'c'].flatMap((id) => stopTimesFor(id, ['1', '2']));
    expect(buildPatterns(trips, stopTimes)[0]?.headsign).toBe('Norte');
    expect(buildPatterns([trip('a', 'R', 0, '')], stopTimesFor('a', ['1', '2']))[0]?.headsign).toBe(
      '',
    );
  });

  it('uses the most frequent shape of the chosen sequence, ignoring other sequences', () => {
    const trips = [
      trip('a', 'R', 0, 'H', 'S2'),
      trip('b', 'R', 0, 'H', 'S2'),
      trip('c', 'R', 0, 'H', 'S1'),
      trip('d', 'R', 0, 'H', 'S9'),
      trip('e', 'R', 0, 'H', 'S9'),
      trip('f', 'R', 0, 'H', 'S9'),
    ];
    const stopTimes = [
      ...['a', 'b', 'c', 'x'].flatMap((id) => stopTimesFor(id, ['1', '2', '3'])),
      ...['d', 'e', 'f'].flatMap((id) => stopTimesFor(id, ['1', '2'])),
    ];
    // 'x' has no trip row; a, b, c share the main sequence.
    expect(buildPatterns([...trips, trip('x', 'R', 0)], stopTimes)[0]?.shapeId).toBe('S2');
  });

  it('breaks shape ties by the smaller id and is null without shapes', () => {
    const tied = [
      trip('a', 'R', 0, 'H', '20'),
      trip('b', 'R', 0, 'H', '10'),
      trip('c', 'R', 0, 'H', ''),
    ];
    const stopTimes = ['a', 'b', 'c'].flatMap((id) => stopTimesFor(id, ['1', '2']));
    expect(buildPatterns(tied, stopTimes)[0]?.shapeId).toBe('10');
    expect(buildPatterns([...tied].reverse(), stopTimes)[0]?.shapeId).toBe('10');
    expect(buildPatterns([trip('c', 'R', 0, 'H', '')], stopTimes)[0]?.shapeId).toBeNull();
  });

  it('sorts by route id numerically, then direction', () => {
    const trips = [trip('a', '18', 1), trip('b', '2', 0), trip('c', '18', 0)];
    const stopTimes = ['a', 'b', 'c'].flatMap((id) => stopTimesFor(id, ['1', '2']));
    expect(
      buildPatterns(trips, stopTimes).map((p) => `${p.routeId}/${String(p.directionId)}`),
    ).toEqual(['2/0', '18/0', '18/1']);
  });
});

describe('stopRoutes', () => {
  it('lists every route stopping at each stop, unique and sorted', () => {
    const trips = [
      { trip_id: 'a', route_id: 'R2' },
      { trip_id: 'b', route_id: 'R1' },
      { trip_id: 'c', route_id: 'R2' },
    ];
    const stopTimes = [
      { trip_id: 'a', stop_id: '1' },
      { trip_id: 'b', stop_id: '1' },
      { trip_id: 'c', stop_id: '1' },
      { trip_id: 'c', stop_id: '2' },
      { trip_id: 'unknown', stop_id: '3' },
    ];
    const result = stopRoutes(trips, stopTimes, (a, b) => a.localeCompare(b));
    expect(Object.fromEntries(result)).toEqual({ '1': ['R1', 'R2'], '2': ['R2'] });
  });
});
