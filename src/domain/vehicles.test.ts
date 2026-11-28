import { describe, expect, it } from 'vitest';

import {
  getLiveVehicles,
  MAX_POSITION_AGE_SECONDS,
  OCCUPANCY_BY_STATUS,
  type VehiclePosition,
} from './vehicles.ts';

// Bus 62 from the 2026-11-21 sample (Saturday 12:19), on line C2 (route 18).
const NOW = 1795259998;
const vehicle = (overrides: Partial<VehiclePosition> = {}): VehiclePosition => ({
  vehicleId: '62',
  plate: '2619LVJ',
  tripId: 'AU00100029_01801001D_12',
  routeId: '18',
  lat: 37.888160705566406,
  lon: -4.774115085601807,
  timestamp: 1795259947,
  speed: 5.277777671813965,
  occupancy: 'many-seats',
  ...overrides,
});

describe('getLiveVehicles', () => {
  it('keeps what the map needs, with lat/lon rounded to 5 decimals and speed to 0.1 m/s', () => {
    expect(getLiveVehicles([vehicle()], NOW)).toEqual([
      {
        id: '62',
        tripId: 'AU00100029_01801001D_12',
        routeId: '18',
        lat: 37.88816,
        lon: -4.77412,
        timestamp: 1795259947,
        speed: 5.3,
        occupancy: 'many-seats',
        plate: '2619LVJ',
      },
    ]);
  });

  it('falls back to the trip id when the bus has no fleet number', () => {
    expect(getLiveVehicles([vehicle({ vehicleId: null })], NOW)[0]?.id).toBe(
      'AU00100029_01801001D_12',
    );
  });

  it('drops readings older than the maximum age', () => {
    const limit = vehicle({ timestamp: NOW - MAX_POSITION_AGE_SECONDS });
    const old = vehicle({ timestamp: NOW - MAX_POSITION_AGE_SECONDS - 1 });
    expect(getLiveVehicles([limit, old], NOW)).toHaveLength(1);
  });

  it('drops vehicles without a route', () => {
    expect(getLiveVehicles([vehicle({ routeId: null })], NOW)).toEqual([]);
  });
});

describe('OCCUPANCY_BY_STATUS', () => {
  it('maps every GTFS-RT status with seating information to a level', () => {
    expect(OCCUPANCY_BY_STATUS).toEqual({
      EMPTY: 'many-seats',
      MANY_SEATS_AVAILABLE: 'many-seats',
      FEW_SEATS_AVAILABLE: 'few-seats',
      STANDING_ROOM_ONLY: 'standing',
      CRUSHED_STANDING_ROOM_ONLY: 'standing',
      FULL: 'standing',
    });
    expect(OCCUPANCY_BY_STATUS.NO_DATA_AVAILABLE).toBeUndefined();
    expect(OCCUPANCY_BY_STATUS.NOT_ACCEPTING_PASSENGERS).toBeUndefined();
  });
});
