import { readFileSync } from 'node:fs';
import { parse } from 'protobufjs';
import { describe, expect, it } from 'vitest';

import gtfsRealtimeProto from './gtfs-realtime.proto?raw';
import { decodeVehiclePositions } from './vehiclePositions.ts';

// Real vehicleposition feed downloaded on 2026-11-21 at 12:19 (Saturday).
const SAMPLE = readFileSync(
  new URL('../../tests/fixtures/gtfs-rt/vehicleposition.pb', import.meta.url),
);

describe('decodeVehiclePositions', () => {
  const vehicles = decodeVehiclePositions(SAMPLE);

  it('decodes every vehicle in the sample with its trip, route, position and occupancy', () => {
    expect(vehicles).toHaveLength(56);
    expect(vehicles[0]).toEqual({
      vehicleId: '62',
      plate: '2619LVJ',
      tripId: 'AU00100029_01801001D_12',
      routeId: '18',
      lat: 37.888160705566406,
      lon: -4.774115085601807,
      timestamp: 1795259947,
      speed: 5.277777671813965,
      occupancy: 'many-seats',
    });
    expect(new Set(vehicles.map((v) => v.tripId)).size).toBe(56);
  });

  it('places every vehicle in Córdoba with a reading from just before the feed was built', () => {
    for (const { lat, lon, timestamp, routeId } of vehicles) {
      expect(routeId).not.toBeNull();
      expect(lat).toBeGreaterThan(37.8);
      expect(lat).toBeLessThan(38);
      expect(lon).toBeGreaterThan(-4.9);
      expect(lon).toBeLessThan(-4.6);
      // Header timestamp 1795259998.
      expect(1795259998 - timestamp).toBeGreaterThanOrEqual(0);
      expect(1795259998 - timestamp).toBeLessThan(120);
    }
  });

  it('maps the occupancy status, null when the bus does not report it', () => {
    const count = (occupancy: string | null) =>
      vehicles.filter((v) => v.occupancy === occupancy).length;
    expect(count('many-seats')).toBe(45);
    expect(count('few-seats')).toBe(6);
    expect(count(null)).toBe(5);
  });

  it('drops vehicles without a trip, position or timestamp and ignores statuses without seating data', () => {
    const FeedMessage = parse(gtfsRealtimeProto).root.lookupType('transit_realtime.FeedMessage');
    const located = {
      position: { latitude: 37.88816, longitude: -4.77412 },
      timestamp: 1795259947,
    };
    const bytes = FeedMessage.encode(
      FeedMessage.fromObject({
        header: { gtfsRealtimeVersion: '2.0', timestamp: 1795259998 },
        entity: [
          {
            id: '1',
            vehicle: { ...located, trip: { tripId: 'T1', routeId: '2' }, occupancyStatus: 'FULL' },
          },
          {
            id: '2',
            vehicle: { ...located, trip: { tripId: 'T2' }, occupancyStatus: 'NO_DATA_AVAILABLE' },
          },
          { id: '3', vehicle: { ...located, vehicle: { id: '62' }, occupancyStatus: 'EMPTY' } },
          { id: '4', tripUpdate: { trip: { tripId: 'T3' } } },
          { id: '5', vehicle: { trip: { tripId: 'T5' }, timestamp: 1795259947 } },
          { id: '6', vehicle: { trip: { tripId: 'T6' }, position: located.position } },
        ],
      }),
    ).finish();
    // Positions are float32 in the protobuf.
    const place = { lat: 37.888160705566406, lon: -4.774119853973389, timestamp: 1795259947 };
    expect(decodeVehiclePositions(bytes)).toEqual([
      {
        vehicleId: null,
        plate: null,
        tripId: 'T1',
        routeId: '2',
        ...place,
        speed: null,
        occupancy: 'standing',
      },
      {
        vehicleId: null,
        plate: null,
        tripId: 'T2',
        routeId: null,
        ...place,
        speed: null,
        occupancy: null,
      },
    ]);
  });

  it('rejects bytes that are not a feed', () => {
    expect(() => decodeVehiclePositions(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
  });
});
