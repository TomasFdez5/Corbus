import { z } from 'astro/zod';

import type { TripUpdate } from '@/domain/arrivals';

import { createCachedFeed, decodeFeedMessage } from './feed.ts';

// Only the fields CorBus uses; everything else is stripped.
const feedSchema = z.object({
  entity: z
    .array(
      z.object({
        tripUpdate: z
          .object({
            trip: z.object({
              tripId: z.string().min(1).optional(),
              startDate: z
                .string()
                .regex(/^\d{8}$/)
                .optional(),
            }),
            stopTimeUpdate: z
              .array(
                z.object({
                  stopSequence: z.number().int().nonnegative().optional(),
                  arrival: z.object({ time: z.number().int().positive().optional() }).optional(),
                  departure: z.object({ time: z.number().int().positive().optional() }).optional(),
                  scheduleRelationship: z.string().optional(),
                }),
              )
              .default([]),
          })
          .optional(),
      }),
    )
    .default([]),
});

/**
 * Decodes a GTFS-RT tripupdate feed into domain trip updates.
 * Entities without a trip id and stop updates without a stop_sequence cannot be matched and are dropped.
 * @throws {Error} On invalid protobuf or a feed that fails validation.
 */
export function decodeTripUpdates(bytes: Uint8Array): TripUpdate[] {
  const feed = feedSchema.parse(decodeFeedMessage(bytes));

  return feed.entity.flatMap(({ tripUpdate }) => {
    const tripId = tripUpdate?.trip.tripId;
    if (!tripUpdate || tripId === undefined) return [];
    const stopTimeUpdates = tripUpdate.stopTimeUpdate
      .flatMap(({ stopSequence, arrival, departure, scheduleRelationship }) =>
        stopSequence === undefined
          ? []
          : [
              {
                stopSequence,
                // Some updates only carry a departure; at a stop both are the same for riders.
                time: arrival?.time ?? departure?.time ?? null,
                skipped: scheduleRelationship === 'SKIPPED',
              },
            ],
      )
      .sort((a, b) => a.stopSequence - b.stopSequence);
    return [{ tripId, startDate: tripUpdate.trip.startDate ?? null, stopTimeUpdates }];
  });
}

/**
 * Current trip updates from Aucorsa, cached in memory for 10 s per instance.
 * @returns {Promise<TripUpdate[] | null>} null when the feed is unavailable or invalid.
 */
export const getTripUpdates = createCachedFeed(
  'tripupdate',
  'https://api.aucorsa.es/GTFSRTapi/api/tripupdate',
  decodeTripUpdates,
);
