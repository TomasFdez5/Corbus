import { z } from 'astro/zod';

import { OCCUPANCY_BY_STATUS, type VehiclePosition } from '@/domain/vehicles';

import { createCachedFeed, decodeFeedMessage } from './feed.ts';

// Only the fields CorBus uses; odometer and bearing are stripped.
const feedSchema = z.object({
  entity: z
    .array(
      z.object({
        vehicle: z
          .object({
            trip: z
              .object({
                tripId: z.string().min(1).optional(),
                routeId: z.string().min(1).optional(),
              })
              .optional(),
            position: z
              .object({
                latitude: z.number().min(-90).max(90),
                longitude: z.number().min(-180).max(180),
                speed: z.number().nonnegative().optional(),
              })
              .optional(),
            vehicle: z
              .object({
                id: z.string().min(1).optional(),
                licensePlate: z.string().min(1).optional(),
              })
              .optional(),
            timestamp: z.number().int().positive().optional(),
            occupancyStatus: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

/**
 * Decodes a GTFS-RT vehicleposition feed. Vehicles without a trip (cannot be matched), a position
 * or a timestamp (cannot be placed nor aged) are dropped.
 * @throws {Error} On invalid protobuf or a feed that fails validation.
 */
export function decodeVehiclePositions(bytes: Uint8Array): VehiclePosition[] {
  const feed = feedSchema.parse(decodeFeedMessage(bytes));
  return feed.entity.flatMap(({ vehicle }) => {
    const tripId = vehicle?.trip?.tripId;
    const position = vehicle?.position;
    const timestamp = vehicle?.timestamp;
    if (tripId === undefined || position === undefined || timestamp === undefined) return [];
    const status = vehicle?.occupancyStatus;
    const occupancy =
      status !== undefined && Object.hasOwn(OCCUPANCY_BY_STATUS, status)
        ? (OCCUPANCY_BY_STATUS[status] ?? null)
        : null;
    return [
      {
        vehicleId: vehicle?.vehicle?.id ?? null,
        plate: vehicle?.vehicle?.licensePlate ?? null,
        tripId,
        routeId: vehicle?.trip?.routeId ?? null,
        lat: position.latitude,
        lon: position.longitude,
        timestamp,
        speed: position.speed ?? null,
        occupancy,
      },
    ];
  });
}

/**
 * Current vehicle positions from Aucorsa, cached in memory for 10 s per instance.
 * @returns {Promise<VehiclePosition[] | null>} null when the feed is unavailable or invalid.
 */
export const getVehiclePositions = createCachedFeed(
  'vehicleposition',
  'https://api.aucorsa.es/GTFSRTapi/api/vehicleposition',
  decodeVehiclePositions,
);
