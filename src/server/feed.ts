import { parse } from 'protobufjs';

import gtfsRealtimeProto from './gtfs-realtime.proto?raw';

const REQUEST_TIMEOUT_MS = 5000;
// The feeds are regenerated every ~11 s.
const CACHE_TTL_MS = 10_000;

const feedMessageType = parse(gtfsRealtimeProto).root.lookupType('transit_realtime.FeedMessage');

/**
 * Decodes a GTFS-RT FeedMessage into a plain object, to be validated by each feed's schema.
 * @throws {Error} On invalid protobuf.
 */
export function decodeFeedMessage(bytes: Uint8Array): unknown {
  // Epochs are uint64: numbers are exact until year 285,000.
  return feedMessageType.toObject(feedMessageType.decode(bytes), { longs: Number, enums: String });
}

/**
 * Returns a getter that fetches `url`, decodes it and caches the result (or null on failure) for 10 s.
 * Concurrent callers share one request.
 */
export function createCachedFeed<T>(
  name: string,
  url: string,
  decode: (bytes: Uint8Array) => T,
): () => Promise<T | null> {
  let cached: { at: number; value: T | null } | undefined;
  let inFlight: Promise<T | null> | undefined;

  const fetchFeed = async (): Promise<T | null> => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`HTTP ${String(response.status)}`);
      }
      return decode(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      console.error(
        `${name} feed unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  };

  return async () => {
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
    inFlight ??= fetchFeed()
      .then((value) => {
        // Failures are cached too, so a down feed is not hammered by every request.
        cached = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inFlight = undefined;
      });
    return inFlight;
  };
}
