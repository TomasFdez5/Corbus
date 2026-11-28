import { describe, expect, it } from 'vitest';

import type { Schedule, ScheduledTrip } from './gtfs/schema.ts';
import { dayType, departureSummary, formatGap, summarizeLines } from './lineSummary.ts';

const min = (minutes: number): number => minutes * 60;
const hm = (hours: number, minutes: number): number => min(hours * 60 + minutes);

function trip(
  routeId: string,
  serviceId: string,
  directionId: 0 | 1,
  sequence: number,
  start: number,
  headsign = 'Centro',
): ScheduledTrip {
  return {
    routeId,
    serviceId,
    directionId,
    headsign,
    sequence,
    shapeId: null,
    times: [start, start + min(10), start + min(20)],
  };
}

describe('dayType', () => {
  it('tells weekdays, Saturdays and Sundays apart', () => {
    expect(dayType('20261123')).toBe(0); // Monday
    expect(dayType('20261127')).toBe(0); // Friday
    expect(dayType('20261128')).toBe(1); // Saturday
    expect(dayType('20261129')).toBe(2); // Sunday
  });
});

describe('departureSummary', () => {
  it('gives first, last and a single usual gap when departures are regular', () => {
    expect(departureSummary([hm(7, 0), hm(7, 15), hm(7, 30), hm(7, 45)])).toEqual({
      first: hm(7, 0),
      last: hm(7, 45),
      gapMin: min(15),
      gapMax: min(15),
    });
  });

  it('gives the middle range of the gaps, in whole minutes, ignoring order and repeats', () => {
    const departures = [
      hm(8, 0),
      hm(6, 0),
      hm(6, 30),
      hm(6, 42),
      hm(6, 54),
      hm(7, 10),
      hm(7, 30),
      hm(6, 0),
    ];
    // Gaps: 30, 12, 12, 16, 20, 30 → 25th–75th percentile 13–27.5 → 13–28 min.
    expect(departureSummary(departures)).toEqual({
      first: hm(6, 0),
      last: hm(8, 0),
      gapMin: min(13),
      gapMax: min(28),
    });
  });

  it('handles a single departure and none', () => {
    expect(departureSummary([hm(9, 0)])).toEqual({
      first: hm(9, 0),
      last: hm(9, 0),
      gapMin: 0,
      gapMax: 0,
    });
    expect(departureSummary([])).toBeNull();
  });
});

describe('summarizeLines', () => {
  const schedule: Pick<Schedule, 'services' | 'stopSequences' | 'trips'> = {
    services: {
      // Two ordinary weekdays and a holiday Tuesday with a Sunday-like timetable.
      LAB: ['20261123', '20261124'],
      FESTIVO: ['20261208'],
      SAB: ['20261128'],
    },
    stopSequences: [
      ['A', 'B', 'C'],
      ['B', 'C', 'D'],
      ['C', 'B', 'A'],
    ],
    trips: {
      l1: trip('01', 'LAB', 0, 0, hm(7, 0), 'Norte'),
      l2: trip('01', 'LAB', 0, 0, hm(7, 20), 'Norte'),
      l3: trip('01', 'LAB', 0, 0, hm(7, 40), 'Norte'),
      // A short trip starting further along: not a departure from the head.
      short: trip('01', 'LAB', 0, 1, hm(7, 50), 'Norte'),
      f1: trip('01', 'FESTIVO', 0, 0, hm(9, 0), 'Norte'),
      s1: trip('01', 'SAB', 0, 0, hm(8, 0), 'Norte'),
      s2: trip('01', 'SAB', 0, 0, hm(8, 30), 'Norte'),
      back: trip('01', 'LAB', 1, 2, hm(7, 30), 'Sur'),
      other: trip('02', 'LAB', 0, 1, hm(10, 0)),
    },
  };
  const [line01, line02, none] = summarizeLines(schedule, ['01', '02', '99']);

  it('keeps each direction main sequence and headsign', () => {
    expect(
      line01?.map(({ direction, sequence, headsign }) => [direction, sequence, headsign]),
    ).toEqual([
      [0, 0, 'Norte'],
      [1, 2, 'Sur'],
    ]);
    expect(line02?.map(({ direction }) => direction)).toEqual([0]);
    expect(none).toEqual([]);
  });

  it('summarizes the usual timetable of each kind of day, leaving one-off days out', () => {
    const [weekdays, saturdays, sundays] = line01?.[0]?.frequencies ?? [];
    // The holiday Tuesday (9:00 only) is outvoted by the two ordinary weekdays.
    expect(weekdays).toEqual({
      first: hm(7, 0),
      last: hm(7, 40),
      gapMin: min(20),
      gapMax: min(20),
    });
    expect(saturdays).toEqual({
      first: hm(8, 0),
      last: hm(8, 30),
      gapMin: min(30),
      gapMax: min(30),
    });
    expect(sundays).toBeNull();
  });
});

describe('formatGap', () => {
  it('reads one number when the gap barely varies, a range otherwise', () => {
    expect(formatGap({ gapMin: min(15), gapMax: min(15) })).toBe('cada 15 min');
    expect(formatGap({ gapMin: min(15), gapMax: min(17) })).toBe('cada 16 min');
    expect(formatGap({ gapMin: min(14), gapMax: min(18) })).toBe('cada 14 a 18 min');
  });

  it('is empty for a single departure', () => {
    expect(formatGap({ gapMin: 0, gapMax: 0 })).toBe('');
  });
});
