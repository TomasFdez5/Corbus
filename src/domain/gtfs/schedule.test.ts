import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { parseGtfsCsv } from './parse.ts';
import { buildSchedule, serializeSchedule } from './schedule.ts';
import {
  calendarDateRowSchema,
  scheduleSchema,
  stopTimeRowSchema,
  tripRowSchema,
  type StopTimeRow,
} from './schema.ts';

const FIXTURE_DIR = new URL('../../../tests/fixtures/gtfs/', import.meta.url);
const read = (name: string): Uint8Array => readFileSync(new URL(name, FIXTURE_DIR));

const trips = parseGtfsCsv(read('trips.txt'), tripRowSchema, 'trips.txt');
const stopTimes = parseGtfsCsv(read('stop_times.txt'), stopTimeRowSchema, 'stop_times.txt');
const calendarDates = parseGtfsCsv(
  read('calendar_dates.txt'),
  calendarDateRowSchema,
  'calendar_dates.txt',
);

describe('buildSchedule', () => {
  const schedule = buildSchedule(trips, stopTimes, calendarDates);

  it('indexes every trip with its route, service, direction and headsign', () => {
    expect(Object.keys(schedule.trips)).toEqual([
      'AU00100029_01801001D_2',
      'AU00100029_01801001D_3',
      'AU00100029_01801001D_5',
      'AU00100060_00203003C_29',
      'AU00100190_0120400BE_12',
    ]);
    expect(schedule.trips.AU00100029_01801001D_2).toMatchObject({
      routeId: '18',
      serviceId: 'AU00100029',
      directionId: 1,
      headsign: 'Tendillas',
      shapeId: '184',
    });
  });

  it('shares stop sequences between trips with the same stops', () => {
    expect(schedule.stopSequences).toHaveLength(4);
    expect(schedule.trips.AU00100029_01801001D_3?.sequence).toBe(
      schedule.trips.AU00100029_01801001D_5?.sequence,
    );
  });

  it('stores times in service-day seconds, including the 24:01 stop', () => {
    const trip = schedule.trips.AU00100060_00203003C_29;
    expect(trip?.times[0]).toBe(23 * 3600 + 26 * 60);
    expect(trip?.times.at(-1)).toBe(24 * 3600 + 60);
    const stopIds = schedule.stopSequences[trip?.sequence ?? -1];
    expect(stopIds?.[0]).toBe('143');
    expect(stopIds?.at(-1)).toBe('105');
    expect(stopIds).toHaveLength(trip?.times.length ?? 0);
  });

  it('lists the sorted service dates', () => {
    expect(schedule.services).toEqual({
      AU00100029: ['20261121', '20261122', '20261128'],
      AU00100060: ['20261121', '20261128'],
      AU00100190: ['20261123', '20261124', '20261125'],
    });
  });

  it('passes its schema and serializes one record per line', () => {
    expect(scheduleSchema.parse(schedule)).toEqual(schedule);
    const text = serializeSchedule(schedule);
    expect(JSON.parse(text)).toEqual(schedule);
    expect(text.split('\n')).toHaveLength(1 + (1 + 3 + 1) + (1 + 4 + 1) + (1 + 5 + 1) + 2);
  });

  it('fails when stop_sequence is not contiguous from 1', () => {
    const gap = stopTimes.map((row): StopTimeRow =>
      row.trip_id === 'AU00100029_01801001D_2' && row.stop_sequence === 13
        ? { ...row, stop_sequence: 14 }
        : row,
    );
    expect(() => buildSchedule(trips, gap, calendarDates)).toThrow(
      /AU00100029_01801001D_2: stop_sequence is not contiguous/,
    );
    const zeroBased = stopTimes.map((row) => ({ ...row, stop_sequence: row.stop_sequence - 1 }));
    expect(() => buildSchedule(trips, zeroBased, calendarDates)).toThrow(/not contiguous/);
  });

  it('fails when arrival and departure differ', () => {
    const [first, ...rest] = stopTimes;
    if (!first) throw new Error('empty fixture');
    expect(() =>
      buildSchedule(trips, [{ ...first, departure_time: '23:27:00' }, ...rest], calendarDates),
    ).toThrow(/arrival and departure differ/);
  });

  it('fails when a stop time references an unknown trip', () => {
    const [first] = stopTimes;
    if (!first) throw new Error('empty fixture');
    expect(() =>
      buildSchedule(trips, [...stopTimes, { ...first, trip_id: 'NOPE' }], calendarDates),
    ).toThrow(/unknown trip NOPE/);
  });
});
