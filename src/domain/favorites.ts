export const FAVORITES_STORAGE_KEY = 'corbus.favoriteStops';
/** Stops the rider opened lately, newest first. */
export const RECENT_STOPS_STORAGE_KEY = 'corbus.recentStops';
export const RECENT_LIMIT = 3;
const STOP_ID = /^\d+$/;

/**
 * Favorite stop ids from their stored JSON, in insertion order.
 * Hand-written instead of Zod, which would add ~21 KB gzip to the islands that read favorites.
 * @param {string | null} raw - Stored value, or null when there is none.
 * @returns {string[]} The ids, or an empty list for anything invalid. Never throws.
 */
export function parseFavorites(raw: string | null): string[] {
  return parseIdList(raw, STOP_ID);
}

/** Recent stop ids from their stored JSON, like parseFavorites. */
export function parseRecentStops(raw: string | null): string[] {
  return parseIdList(raw, STOP_ID).slice(0, RECENT_LIMIT);
}

/** Puts `id` first, without repeating it, keeping at most `limit` ids. */
export function pushRecent(
  ids: readonly string[],
  id: string,
  limit: number = RECENT_LIMIT,
): string[] {
  return [id, ...ids.filter((recent) => recent !== id)].slice(0, limit);
}

function parseIdList(raw: string | null, pattern: RegExp): string[] {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  return isIdList(value, pattern) ? value : [];
}

/** Removes `id` if present, otherwise appends it. */
export function toggleFavorite(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((favorite) => favorite !== id) : [...ids, id];
}

function isIdList(value: unknown, pattern: RegExp): value is string[] {
  if (!Array.isArray(value)) return false;
  const items: unknown[] = value;
  return (
    items.every((item) => typeof item === 'string' && pattern.test(item)) &&
    new Set(items).size === items.length
  );
}
