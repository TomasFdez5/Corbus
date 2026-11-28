import type { APIRoute } from 'astro';
import { z } from 'astro/zod';

import { getStopAlerts, type AlertSummary } from '@/domain/alerts';
import { getStopArrivals, type Arrival } from '@/domain/arrivals';
import { TIME_ZONE } from '@/domain/timeFormat';
import { getStop } from '@/lib/gtfs';
import { getAlerts } from '@/server/alerts';
import { getSchedule } from '@/server/schedule';
import { getTripUpdates } from '@/server/tripUpdates';
import { getVehiclePositions } from '@/server/vehiclePositions';

export const prerender = false;

const OK_CACHE_CONTROL = 'public, s-maxage=10, stale-while-revalidate=20';
// Unknown ids only change with a new GTFS build, and every deploy purges the CDN.
const NOT_FOUND_CACHE_CONTROL = 'public, max-age=3600, s-maxage=86400';

export type StopArrivalsResponse = {
  stopId: string;
  /** Epoch seconds. */
  generatedAt: number;
  /** false when the tripupdate feed is unavailable: no arrival is live. */
  live: boolean;
  /** Detours affecting this stop; empty when there are none or the alert feed is down. */
  alerts: AlertSummary[];
  arrivals: Arrival[];
};

const paramsSchema = z.object({ id: z.string().min(1).max(16) });

export const GET = (async ({ params }) => {
  const parsed = paramsSchema.safeParse(params);
  const stop = parsed.success ? getStop(parsed.data.id) : undefined;
  if (!stop) {
    return json({ error: 'Parada no encontrada' }, 404, NOT_FOUND_CACHE_CONTROL);
  }

  // Each getter resolves to null on failure, so one feed down never breaks the response.
  const [tripUpdates, vehicles, alerts] = await Promise.all([
    getTripUpdates(),
    getVehiclePositions(),
    getAlerts(),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const body: StopArrivalsResponse = {
    stopId: stop.id,
    generatedAt: now,
    live: tripUpdates !== null,
    alerts: getStopAlerts(alerts ?? [], stop.id, stop.routeIds),
    arrivals: getStopArrivals({
      stopId: stop.id,
      now,
      schedule: getSchedule(),
      tripUpdates,
      vehicles,
      timeZone: TIME_ZONE,
    }),
  };
  return json(body, 200, OK_CACHE_CONTROL);
}) satisfies APIRoute;

function json(body: unknown, status: number, cacheControl: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}
