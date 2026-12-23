import type { APIRoute } from 'astro';

import { buildNetworkData } from '@/domain/network';
import { getMeta, getRoutes, getStops } from '@/lib/gtfs';
import { getPaths, getShapes } from '@/lib/network';
import { getSchedule } from '@/server/schedule';

// Prerendered at build time into a static /datos/red.json.
export const GET = (() => {
  const meta = getMeta();
  return Response.json(
    buildNetworkData({
      version: meta.builtAt,
      serviceStart: meta.serviceStart,
      serviceEnd: meta.serviceEnd,
      routes: getRoutes(),
      stops: getStops(),
      schedule: getSchedule(),
      shapes: getShapes(),
      paths: getPaths(),
    }),
  );
}) satisfies APIRoute;
