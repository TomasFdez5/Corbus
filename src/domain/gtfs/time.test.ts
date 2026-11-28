import { describe, expect, it } from 'vitest';

import { parseGtfsTime } from './time.ts';

describe('parseGtfsTime', () => {
  it('converts HH:MM:SS into seconds since the start of the service day', () => {
    expect(parseGtfsTime('00:00:00')).toBe(0);
    expect(parseGtfsTime('06:00:00')).toBe(21_600);
    expect(parseGtfsTime('23:59:59')).toBe(86_399);
  });

  it('accepts times at or past 24:00 (extended service day)', () => {
    expect(parseGtfsTime('24:01:00')).toBe(86_460);
    expect(parseGtfsTime('25:10:00')).toBe(90_600);
  });

  it('accepts single-digit hours', () => {
    expect(parseGtfsTime('6:05:09')).toBe(21_909);
  });

  it.each(['', '6:05', '06:60:00', '06:00:60', 'ab:cd:ef', '06:00:00:00', '-1:00:00'])(
    'rejects %j',
    (value) => {
      expect(() => parseGtfsTime(value)).toThrow(/Invalid GTFS time/);
    },
  );
});
