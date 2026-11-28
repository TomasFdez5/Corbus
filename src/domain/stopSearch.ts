export const SEARCH_LIMIT = 8;
const MIN_TEXT_QUERY_LENGTH = 2;
const DIGITS = /^\d+$/;

type SearchableStop = { id: string; name: string };

/** Lowercase, accent-free, punctuation-free text with single spaces: "Avda. Núñez D.C." → "avda nunez dc". */
export function normalizeText(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      // Dots and apostrophes join their letters ("D.C." → "dc"); any other symbol separates words.
      .replace(/[.']/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  );
}

/** Whether a query is long enough to search: any number, or text of at least two characters. */
export function isSearchableQuery(query: string): boolean {
  const normalized = normalizeText(query);
  return DIGITS.test(normalized) || normalized.length >= MIN_TEXT_QUERY_LENGTH;
}

/**
 * Stops matching a stop number or name, most relevant first.
 * @param {readonly T[]} stops - Stops to search.
 * @param {string} query - Raw user input.
 * @param {number} limit - Maximum number of results.
 * @returns {T[]} Matching stops; empty for queries that are not searchable.
 */
export function searchStops<T extends SearchableStop>(
  stops: readonly T[],
  query: string,
  limit: number = SEARCH_LIMIT,
): T[] {
  if (!isSearchableQuery(query)) return [];
  const normalized = normalizeText(query);
  const matches = DIGITS.test(normalized)
    ? searchByNumber(stops, normalized)
    : searchByName(stops, normalized);
  return matches.slice(0, limit);
}

function searchByNumber<T extends SearchableStop>(stops: readonly T[], digits: string): T[] {
  return stops
    .filter((stop) => stop.id.startsWith(digits))
    .sort((a, b) => Number(b.id === digits) - Number(a.id === digits) || byStopNumber(a, b));
}

function searchByName<T extends SearchableStop>(stops: readonly T[], query: string): T[] {
  const words = query.split(' ');
  const firstWord = words[0] ?? query;
  const rank = (name: string): number => {
    if (name.startsWith(query)) return 0;
    if (name.split(' ').some((word) => word.startsWith(firstWord))) return 1;
    return 2;
  };

  return stops
    .map((stop) => ({ stop, name: normalizeText(stop.name) }))
    .filter(({ name }) => words.every((word) => name.includes(word)))
    .map(({ stop, name }) => ({ stop, rank: rank(name) }))
    .sort((a, b) => a.rank - b.rank || byStopNumber(a.stop, b.stop))
    .map(({ stop }) => stop);
}

function byStopNumber(a: SearchableStop, b: SearchableStop): number {
  return Number(a.id) - Number(b.id);
}
