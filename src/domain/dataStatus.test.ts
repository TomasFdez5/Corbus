import { describe, expect, it } from 'vitest';

import { dataStatus, hasGps, staleSeconds, type LiveFeed } from './dataStatus.ts';

const NOW = 1_800_000_000;
const feed = (overrides: Partial<LiveFeed>, readingAge = 10): LiveFeed => ({
  data: { live: true, vehicles: [{ timestamp: NOW - 400 }, { timestamp: NOW - readingAge }] },
  failed: false,
  receivedAt: NOW - 5,
  ...overrides,
});

describe('hasGps', () => {
  it('needs a live feed with a reading from the last five minutes', () => {
    expect(hasGps(feed({}).data, NOW)).toBe(true);
    expect(hasGps(feed({}, 300).data, NOW)).toBe(false);
    expect(hasGps({ live: false, vehicles: [{ timestamp: NOW }] }, NOW)).toBe(false);
    expect(hasGps({ live: true, vehicles: [] }, NOW)).toBe(false);
    expect(hasGps(null, NOW)).toBe(false);
  });
});

describe('dataStatus', () => {
  it('is live with fresh GPS', () => {
    expect(dataStatus(feed({}), true, NOW)).toEqual({ kind: 'live' });
  });

  it('falls back to the schedule when GPS is older than two minutes', () => {
    expect(dataStatus(feed({}, 200), true, NOW)).toEqual({ kind: 'schedule' });
  });

  it('is offline without network or when a later request failed, keeping the last time', () => {
    expect(dataStatus(feed({}), false, NOW)).toEqual({ kind: 'offline', since: NOW - 5 });
    expect(dataStatus(feed({ failed: true }), true, NOW)).toEqual({
      kind: 'offline',
      since: NOW - 5,
    });
  });

  it('is unknown before the first response and the schedule if it fails', () => {
    const empty = { data: null, receivedAt: null };
    expect(dataStatus(feed(empty), true, NOW)).toBeNull();
    expect(dataStatus(feed({ ...empty, failed: true }), true, NOW)).toEqual({ kind: 'schedule' });
  });

  it('is the schedule when the feed has no recent positions', () => {
    expect(dataStatus(feed({}, 600), true, NOW)).toEqual({ kind: 'schedule' });
    expect(
      dataStatus(feed({ data: { live: false, vehicles: [{ timestamp: NOW }] } }), true, NOW),
    ).toEqual({ kind: 'schedule' });
  });
});

describe('staleSeconds', () => {
  it('is null while the last update is at most 30 s old', () => {
    expect(staleSeconds(1000, 900, 1000)).toBeNull();
    expect(staleSeconds(1000, 900, 1030)).toBeNull();
  });

  it('counts the seconds without updating past 30 s', () => {
    expect(staleSeconds(1000, 900, 1031)).toBe(31);
    expect(staleSeconds(1000, 900, 1120)).toBe(120);
  });

  it('counts from when the app opened before the first update', () => {
    expect(staleSeconds(null, 1000, 1020)).toBeNull();
    expect(staleSeconds(null, 1000, 1045)).toBe(45);
  });
});
