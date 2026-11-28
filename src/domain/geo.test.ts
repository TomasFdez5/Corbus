import { describe, expect, it } from 'vitest';

import {
  distanceMeters,
  formatDistance,
  MAX_WALKING_DISTANCE_METERS,
  nearestStops,
  walkingSeconds,
} from './geo.ts';

// Real stops from the 2026-11-21 feed, rounded like /paradas.json.
const stop143 = { id: '143', lat: 37.86638, lon: -4.79681 };
const stop144 = { id: '144', lat: 37.86655, lon: -4.79717 };
const stop2021 = { id: '2021', lat: 37.86648, lon: -4.79702 };
const stop60 = { id: '60', lat: 37.89101, lon: -4.77857 };
const stops = [stop60, stop144, stop143, stop2021];

describe('distanceMeters', () => {
  it('matches an independent calculation between stops 143 and 60', () => {
    // Spherical law of cosines with the same radius: 3172.3 m.
    expect(distanceMeters(stop143, stop60)).toBeCloseTo(3172.3, 0);
  });

  it('is zero for the same point and symmetric', () => {
    expect(distanceMeters(stop143, stop143)).toBe(0);
    expect(distanceMeters(stop144, stop143)).toBeCloseTo(distanceMeters(stop143, stop144), 6);
  });
});

describe('nearestStops', () => {
  it('sorts by distance and includes the stop at the position', () => {
    expect(nearestStops(stops, stop143).map(({ stop }) => stop.id)).toEqual(['143', '2021', '144']);
    expect(nearestStops(stops, stop143)[0]?.distanceMeters).toBe(0);
  });

  it('honours the limit', () => {
    expect(nearestStops(stops, stop143, { limit: 2 }).map(({ stop }) => stop.id)).toEqual([
      '143',
      '2021',
    ]);
  });

  it('drops stops beyond the radius', () => {
    expect(
      nearestStops(stops, stop143, { maxDistanceMeters: 30 }).map(({ stop }) => stop.id),
    ).toEqual(['143', '2021']);
    expect(nearestStops([stop60], stop143)).toEqual([]);
  });
});

describe('formatDistance', () => {
  it('rounds meters to tens', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(124)).toBe('120 m');
  });

  it('switches to kilometers with a decimal comma', () => {
    expect(formatDistance(996)).toBe('1 km');
    expect(formatDistance(1234)).toBe('1,2 km');
  });
});

describe('walkingSeconds', () => {
  it('walks the straight line × 1.3 at 1.2 m/s', () => {
    expect(walkingSeconds(0)).toBe(0);
    expect(walkingSeconds(120)).toBeCloseTo(130, 6);
    expect(walkingSeconds(450)).toBeCloseTo(487.5, 6);
  });

  it('gives known figures in whole minutes', () => {
    expect(Math.round(walkingSeconds(300) / 60)).toBe(5);
    expect(Math.round(walkingSeconds(450) / 60)).toBe(8);
    expect(Math.round(walkingSeconds(MAX_WALKING_DISTANCE_METERS) / 60)).toBe(36);
  });
});
