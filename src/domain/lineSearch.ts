import { normalizeText } from './stopSearch.ts';

// One letter would match almost every name.
const MIN_NAME_QUERY_LENGTH = 2;

type SearchableLine = { shortName: string; longName: string };

/**
 * Lines matching a query by code ("2" finds "02") or by a word of their name, which lists the
 * neighbourhoods they serve ("fatima" finds "Fátima - Tendillas"), from two characters on.
 * An empty query matches all.
 */
export function searchLines<T extends SearchableLine>(lines: readonly T[], query: string): T[] {
  const normalized = normalizeText(query);
  if (normalized === '') return [...lines];
  const code = normalized.replace(/\s/g, '');
  return lines.filter((line) => {
    const shortName = normalizeText(line.shortName);
    return (
      matchesCode(shortName, code) ||
      shortName.startsWith(code) ||
      (normalized.length >= MIN_NAME_QUERY_LENGTH &&
        normalizeText(line.longName).includes(normalized))
    );
  });
}

/** Whether a query is exactly the code of a line ("3" or "03" for line 03), so lines lead. */
export function isLineCode(lines: readonly SearchableLine[], query: string): boolean {
  const code = normalizeText(query).replace(/\s/g, '');
  return code !== '' && lines.some((line) => matchesCode(normalizeText(line.shortName), code));
}

function matchesCode(shortName: string, code: string): boolean {
  return shortName === code || shortName.replace(/^0+(?=\d)/, '') === code;
}
