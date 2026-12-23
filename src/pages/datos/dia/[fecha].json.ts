import type { APIRoute, GetStaticPaths } from 'astro';

import { buildDayData } from '@/domain/network';
import { getMeta, getRoutes } from '@/lib/gtfs';
import { getPaths } from '@/lib/network';
import { getSchedule } from '@/server/schedule';

// One prerendered file per service date, so the app only downloads the days it needs.
export const getStaticPaths = (() => {
  const dates = new Set(Object.values(getSchedule().services).flat());
  return [...dates].sort().map((fecha) => ({ params: { fecha } }));
}) satisfies GetStaticPaths;

export const GET = (({ params }) =>
  Response.json(
    buildDayData({
      version: getMeta().builtAt,
      date: params.fecha ?? '',
      schedule: getSchedule(),
      routes: getRoutes(),
      paths: getPaths(),
    }),
  )) satisfies APIRoute;
