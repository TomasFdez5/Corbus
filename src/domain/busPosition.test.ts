import { describe, expect, it } from 'vitest';

import {
  advance,
  applyReading,
  MAX_EXTRAPOLATION_SECONDS,
  MIN_SPEED,
  nextStopIndex,
  readingLimit,
  scheduledDistance,
  scheduledSpeed,
  scheduledTimeAt,
  SNAP_METERS,
  tripServiceDay,
  type ServiceDay,
  type Tracker,
} from './busPosition.ts';

// Three stops 600 m apart, 2 minutes between them: 5 m/s.
const path = { stopDistances: [0, 600, 1200] };
const trip = { times: [36_000, 36_120, 36_240] };

describe('scheduledDistance', () => {
  it('interpolates between stops by time', () => {
    expect(scheduledDistance(trip, path, 36_000)).toBe(0);
    expect(scheduledDistance(trip, path, 36_060)).toBe(300);
    expect(scheduledDistance(trip, path, 36_180)).toBe(900);
    expect(scheduledDistance(trip, path, 36_240)).toBe(1200);
  });

  it('is null outside the trip', () => {
    expect(scheduledDistance(trip, path, 35_999)).toBeNull();
    expect(scheduledDistance(trip, path, 36_241)).toBeNull();
  });
});

describe('scheduledTimeAt', () => {
  it('is the inverse of scheduledDistance inside the trip and clamps outside', () => {
    expect(scheduledTimeAt(trip, path, 300)).toBe(36_060);
    expect(scheduledTimeAt(trip, path, -10)).toBe(36_000);
    expect(scheduledTimeAt(trip, path, 5000)).toBe(36_240);
  });
});

describe('nextStopIndex', () => {
  it('counts a stop as reached a few meters before it', () => {
    expect(nextStopIndex(path, 0)).toBe(1);
    expect(nextStopIndex(path, 590)).toBe(1);
    expect(nextStopIndex(path, 595)).toBe(2);
    expect(nextStopIndex(path, 610)).toBe(2);
    expect(nextStopIndex(path, 1200)).toBeNull();
  });
});

describe('scheduledSpeed', () => {
  it('is the length of the current stretch over its scheduled time', () => {
    expect(scheduledSpeed(trip, path, 300)).toBe(5);
  });

  it('falls back to the minimum speed for zero-length or zero-time stretches', () => {
    expect(scheduledSpeed({ times: [0, 0, 0] }, path, 300)).toBe(MIN_SPEED);
  });
});

describe('applyReading', () => {
  const first = applyReading(undefined, { tripId: 'T', time: 1000, distance: 100 });

  it('starts a tracker at the reading', () => {
    expect(first).toEqual({
      tripId: 'T',
      readingTime: 1000,
      readingDistance: 100,
      measuredSpeed: null,
      shown: 100,
      shownAt: 1000,
    });
  });

  it('measures speed between readings and averages it with the previous one', () => {
    const second = applyReading(first, { tripId: 'T', time: 1030, distance: 400 });
    expect(second.measuredSpeed).toBe(10);
    const third = applyReading(second, { tripId: 'T', time: 1060, distance: 520 });
    expect(third.measuredSpeed).toBe(7);
    // The shown position is left to advance().
    expect(third.shown).toBe(100);
  });

  it('ignores repeated readings, too-close readings and big backward jumps for speed', () => {
    expect(applyReading(first, { tripId: 'T', time: 1000, distance: 900 })).toBe(first);
    expect(
      applyReading(first, { tripId: 'T', time: 1002, distance: 120 }).measuredSpeed,
    ).toBeNull();
    expect(applyReading(first, { tripId: 'T', time: 1030, distance: 0 }).measuredSpeed).toBeNull();
  });

  it('starts over when the bus begins another trip', () => {
    expect(applyReading(first, { tripId: 'U', time: 1030, distance: 5 }).shown).toBe(5);
  });
});

describe('advance', () => {
  const tracker: Tracker = {
    tripId: 'T',
    readingTime: 1000,
    readingDistance: 100,
    measuredSpeed: 10,
    shown: 100,
    shownAt: 1000,
  };

  it('glides towards the reading moved forward at the measured speed', () => {
    const next = advance(tracker, 1010, 5, 5000);
    // Target 200 m; after 10 s of smoothing the gap is almost closed.
    expect(next.shown).toBeGreaterThan(199);
    expect(next.shown).toBeLessThanOrEqual(200);
    expect(next.shownAt).toBe(1010);
  });

  it('uses the scheduled speed while the measured one is unknown or slow, within limits', () => {
    expect(advance({ ...tracker, measuredSpeed: null }, 1010, 5, 5000).shown).toBeCloseTo(150, 0);
    expect(advance({ ...tracker, measuredSpeed: 0.5 }, 1010, 1, 5000).shown).toBeCloseTo(
      100 + MIN_SPEED * 10,
      0,
    );
  });

  it('never passes the limit and stops extrapolating old readings', () => {
    expect(advance(tracker, 1060, 5, 300).shown).toBeLessThanOrEqual(300);
    const old = advance({ ...tracker, shown: 100 + 10 * MAX_EXTRAPOLATION_SECONDS }, 5000, 5, 1e6);
    expect(old.shown).toBe(100 + 10 * MAX_EXTRAPOLATION_SECONDS);
  });

  it('jumps instead of gliding when far from the target', () => {
    const far = advance({ ...tracker, shown: 100 - SNAP_METERS - 50 }, 1000.1, 5, 5000);
    expect(far.shown).toBeCloseTo(101, 0);
  });
});

describe('readingLimit', () => {
  it('is the next stop after the reading, or the end of the path', () => {
    expect(readingLimit(path, 100)).toBe(600);
    expect(readingLimit(path, 1195)).toBe(1200);
    expect(readingLimit(path, 1200)).toBe(1200);
  });
});

describe('tripServiceDay', () => {
  const today = { date: '20261121', start: 1_000_000 };
  const yesterday = { date: '20261120', start: 1_000_000 - 86_400 };

  it('picks the day whose schedule has the trip running now', () => {
    // A trip at 24:30 of yesterday's service day, seen at 00:35 today.
    const late = { times: [86_400 + 1200, 86_400 + 2400] };
    expect(tripServiceDay(late, [today, yesterday], today.start + 2100)).toBe(yesterday);
    const morning = { times: [36_000, 37_000] };
    expect(tripServiceDay(morning, [today, yesterday], today.start + 36_500)).toBe(today);
  });

  it('prefers the latest day on a tie and is undefined without days', () => {
    expect(tripServiceDay(trip, [yesterday, today], today.start - 500_000)).toBe(yesterday);
    expect(tripServiceDay<ServiceDay>(trip, [], 0)).toBeUndefined();
  });
});
