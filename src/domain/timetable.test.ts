import { describe, expect, it } from 'vitest';

import type { LoadedDay } from './fleet.ts';
import type { Trip } from './network.ts';
import { lineDirections, lineTimetable, nextDepartures } from './timetable.ts';

const DAY_START = 1_800_000_000;

const trip = (overrides: Partial<Trip>): Trip => ({
  id: 'T',
  route: 0,
  direction: 0,
  stops: [0, 1, 2],
  path: null,
  headsign: 'Norte',
  times: [0, 300, 600],
  ...overrides,
});

const day = (trips: Trip[]): LoadedDay => ({
  date: '20261121',
  start: DAY_START,
  schedule: {
    date: '20261121',
    trips,
    tripsById: new Map(trips.map((item) => [item.id, item])),
  },
});

describe('lineTimetable', () => {
  it('lists the times of the line and direction at the stop, sorted, in epoch seconds', () => {
    const schedule = day([
      trip({ id: 'B', times: [36_000, 36_300, 36_600] }),
      trip({ id: 'A', times: [32_400, 32_700, 33_000] }),
      trip({ id: 'Other line', route: 1, times: [30_000, 30_300, 30_600] }),
      trip({ id: 'Back', direction: 1, stops: [2, 1, 0], times: [31_000, 31_300, 31_600] }),
    ]);
    expect(lineTimetable(schedule, 0, 0, 1)).toEqual([DAY_START + 32_700, DAY_START + 36_300]);
    expect(lineTimetable(schedule, 0, 1, 1)).toEqual([DAY_START + 31_300]);
  });

  it('keeps times past 24:00 on the same service day', () => {
    const schedule = day([trip({ times: [86_100, 86_400, 87_000] })]);
    expect(lineTimetable(schedule, 0, 0, 1)).toEqual([DAY_START + 86_400]);
  });

  it('counts a stop twice when a loop passes it twice', () => {
    const loop = trip({ stops: [0, 1, 2, 1, 0], times: [0, 300, 600, 900, 1200] });
    expect(lineTimetable(day([loop]), 0, 0, 1)).toEqual([DAY_START + 300, DAY_START + 900]);
  });

  it('leaves out the last stop of a trip, where nobody boards', () => {
    expect(lineTimetable(day([trip({})]), 0, 0, 2)).toEqual([]);
    const loop = trip({ stops: [0, 1, 0], times: [0, 300, 600] });
    expect(lineTimetable(day([loop]), 0, 0, 0)).toEqual([DAY_START]);
  });

  it('is empty when the line has no service that day', () => {
    expect(lineTimetable(day([]), 0, 0, 0)).toEqual([]);
  });
});

describe('nextDepartures', () => {
  const NEXT_DAY_START = DAY_START + 86_400;
  const nextDay = (trips: Trip[]): LoadedDay => ({
    ...day(trips),
    date: '20261122',
    start: NEXT_DAY_START,
  });

  it('lists the passes by the stop from now on, across lines, sorted and limited', () => {
    const schedule = day([
      trip({ id: 'Past', times: [0, 100, 200] }),
      trip({ id: 'B', route: 1, headsign: 'Sur', times: [50_000, 50_300, 50_600] }),
      trip({ id: 'A', times: [40_000, 40_300, 40_600] }),
      trip({ id: 'Late', times: [60_000, 60_300, 60_600] }),
    ]);
    const found = nextDepartures([schedule], 1, DAY_START + 30_000, 2);
    expect(found.map(({ tripId, routeIndex, time }) => [tripId, routeIndex, time])).toEqual([
      ['A', 0, DAY_START + 40_300],
      ['B', 1, DAY_START + 50_300],
    ]);
    expect(found[1]?.headsign).toBe('Sur');
  });

  it('reaches into the next day once the last bus has gone', () => {
    const today = day([trip({ id: 'Last', times: [80_000, 80_300, 80_600] })]);
    const tomorrow = nextDay([trip({ id: 'First', times: [21_000, 21_300, 21_600] })]);
    const found = nextDepartures([today, tomorrow], 1, DAY_START + 85_000, 3);
    expect(found.map(({ tripId, time }) => [tripId, time])).toEqual([
      ['First', NEXT_DAY_START + 21_300],
    ]);
  });

  it('does not list the last stop of a trip', () => {
    expect(nextDepartures([day([trip({})])], 2, DAY_START, 3)).toEqual([]);
  });

  it('is empty without service', () => {
    expect(nextDepartures([], 1, DAY_START, 3)).toEqual([]);
  });
});

describe('lineDirections', () => {
  it('describes each direction by its most common headsign and boardable stops', () => {
    const schedule = day([
      trip({ id: 'A' }),
      trip({ id: 'B' }),
      trip({ id: 'Short', stops: [1, 2], times: [0, 300], headsign: 'Centro' }),
      trip({ id: 'Back', direction: 1, stops: [2, 1, 0], headsign: 'Sur' }),
    ]);
    expect(lineDirections(schedule, 0)).toEqual([
      { direction: 0, headsign: 'Norte', stops: [0, 1] },
      { direction: 1, headsign: 'Sur', stops: [2, 1] },
    ]);
  });

  it('lists a stop a loop passes twice once', () => {
    const loop = trip({ stops: [0, 1, 2, 1, 0], times: [0, 300, 600, 900, 1200] });
    expect(lineDirections(day([loop]), 0)).toEqual([
      { direction: 0, headsign: 'Norte', stops: [0, 1, 2] },
    ]);
  });

  it('is empty without service', () => {
    expect(lineDirections(day([trip({ route: 1 })]), 0)).toEqual([]);
  });
});
