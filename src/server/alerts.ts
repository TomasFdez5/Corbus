import { z } from 'astro/zod';

import type { Alert } from '@/domain/alerts';

import { createCachedFeed, decodeFeedMessage } from './feed.ts';

const translatedStringSchema = z
  .object({
    translation: z
      .array(z.object({ text: z.string(), language: z.string().optional() }))
      .default([]),
  })
  .optional();

// Only the fields CorBus uses; Aucorsa sends no active_period, so every alert is current.
const feedSchema = z.object({
  entity: z
    .array(
      z.object({
        alert: z
          .object({
            informedEntity: z
              .array(
                z.object({
                  routeId: z.string().min(1).optional(),
                  stopId: z.string().min(1).optional(),
                }),
              )
              .default([]),
            headerText: translatedStringSchema,
            descriptionText: translatedStringSchema,
            url: translatedStringSchema,
          })
          .optional(),
      }),
    )
    .default([]),
});

type TranslatedString = z.infer<typeof translatedStringSchema>;

/** The Spanish translation if there is one, otherwise the first; empty when there is none. */
function spanish(value: TranslatedString): string {
  const translations = value?.translation ?? [];
  const text = (translations.find(({ language }) => language === 'es') ?? translations[0])?.text;
  return text?.trim() ?? '';
}

// The url ends up in an href: anything but http(s) (e.g. javascript:) is dropped.
function safeUrl(value: string): string | null {
  return /^https?:\/\//i.test(value) ? value : null;
}

/**
 * Decodes a GTFS-RT alert feed. Alerts without a title or affected entities are dropped.
 * @throws {Error} On invalid protobuf or a feed that fails validation.
 */
export function decodeAlerts(bytes: Uint8Array): Alert[] {
  const feed = feedSchema.parse(decodeFeedMessage(bytes));
  return feed.entity.flatMap(({ alert }) => {
    if (!alert) return [];
    const title = spanish(alert.headerText);
    if (title === '') return [];
    const ids = (key: 'stopId' | 'routeId'): string[] => [
      ...new Set(alert.informedEntity.flatMap((entity) => entity[key] ?? [])),
    ];
    const stopIds = ids('stopId');
    const routeIds = ids('routeId');
    if (stopIds.length === 0 && routeIds.length === 0) return [];
    return [
      {
        title,
        text: spanish(alert.descriptionText),
        url: safeUrl(spanish(alert.url)),
        stopIds,
        routeIds,
      },
    ];
  });
}

/**
 * Current alerts from Aucorsa, cached in memory for 10 s per instance.
 * @returns {Promise<Alert[] | null>} null when the feed is unavailable or invalid.
 */
export const getAlerts = createCachedFeed(
  'alert',
  'https://api.aucorsa.es/GTFSRTapi/api/alert',
  decodeAlerts,
);
