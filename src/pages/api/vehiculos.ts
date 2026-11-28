import type { APIRoute } from 'astro';

import { getLineAlerts, type LineAlert } from '@/domain/alerts';
import { getLiveVehicles, type LiveVehicle } from '@/domain/vehicles';
import { getAlerts } from '@/server/alerts';
import { getVehiclePositions } from '@/server/vehiclePositions';

export const prerender = false;

const CACHE_CONTROL = 'public, s-maxage=10, stale-while-revalidate=20';

export type VehiclesResponse = {
  /** Epoch seconds. */
  generatedAt: number;
  /** false when the vehicle feed is unavailable: the map falls back to the schedule. */
  live: boolean;
  /** Detours of every line; empty when there are none or the alert feed is down. */
  alerts: LineAlert[];
  vehicles: LiveVehicle[];
};

export const GET = (async () => {
  // Each getter resolves to null on failure, so one feed down never breaks the response.
  const [vehicles, alerts] = await Promise.all([getVehiclePositions(), getAlerts()]);
  const now = Math.floor(Date.now() / 1000);
  const body: VehiclesResponse = {
    generatedAt: now,
    live: vehicles !== null,
    alerts: getLineAlerts(alerts ?? []),
    vehicles: getLiveVehicles(vehicles ?? [], now),
  };
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': CACHE_CONTROL },
  });
}) satisfies APIRoute;
