import { describe, expect, it } from 'vitest';

import { addDays, localGtfsDate, serviceDayStart } from './serviceTime.ts';

const TZ = 'Europe/Madrid';
const epoch = (iso: string): number => Date.parse(iso) / 1000;

describe('serviceDayStart', () => {
  it('is local midnight on a normal day', () => {
    // CET is UTC+1.
    expect(serviceDayStart('20261121', TZ)).toBe(epoch('2026-11-20T23:00:00Z'));
  });

  it('is an hour after local midnight when clocks go back (2026-10-25)', () => {
    // Midnight is 22:00Z (CEST); noon is 11:00Z (CET), so noon − 12 h is 23:00Z the day before.
    expect(serviceDayStart('20261025', TZ)).toBe(epoch('2026-10-24T23:00:00Z'));
  });

  it('is an hour before local midnight when clocks go forward (2027-03-28)', () => {
    // Midnight is 23:00Z (CET); noon is 10:00Z (CEST), so noon − 12 h is 22:00Z the day before.
    expect(serviceDayStart('20270328', TZ)).toBe(epoch('2027-03-27T22:00:00Z'));
  });

  it('rejects malformed dates', () => {
    expect(() => serviceDayStart('2026-11-21', TZ)).toThrow(/Invalid GTFS date/);
  });
});

describe('localGtfsDate', () => {
  it('uses the local calendar date', () => {
    expect(localGtfsDate(epoch('2026-11-20T23:30:00Z'), TZ)).toBe('20261121');
    expect(localGtfsDate(epoch('2026-11-20T22:59:59Z'), TZ)).toBe('20261120');
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('20261231', 1)).toBe('20270101');
    expect(addDays('20270301', -1)).toBe('20270228');
  });
});
