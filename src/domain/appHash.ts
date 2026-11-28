// App state kept in the URL hash, so a view can be shared and survives a reload:
// #l=c2&p=143&b=<trip id>&v=mapa. The line is a route slug.

/** Screens kept in the hash; the stops home is the default (no `v`). */
export const APP_VIEWS = ['buscar', 'ir', 'lineas', 'mapa', 'cerca'] as const;
export type AppView = (typeof APP_VIEWS)[number];

export type AppHash = {
  /** Selected route slug; null shows every line. */
  line: string | null;
  /** Open stop id. */
  stop: string | null;
  /** Followed trip id. */
  trip: string | null;
  /** Open view; null is the stops home. */
  view: AppView | null;
};

export const EMPTY_HASH: AppHash = { line: null, stop: null, trip: null, view: null };

/** Reads the hash; unknown keys and malformed values are ignored. */
export function parseHash(hash: string): AppHash {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const line = params.get('l')?.trim().toLowerCase() ?? '';
  return {
    line: /^[a-z0-9]+$/.test(line) ? line : null,
    stop: nonEmpty(params.get('p')),
    trip: nonEmpty(params.get('b')),
    view: parseView(params.get('v')),
  };
}

/** Writes the state as a hash ("" when there is nothing to keep). */
export function formatHash({ line, stop, trip, view }: AppHash): string {
  const parts: string[] = [];
  if (line !== null) parts.push(`l=${encodeURIComponent(line)}`);
  if (stop !== null) parts.push(`p=${encodeURIComponent(stop)}`);
  if (trip !== null) parts.push(`b=${encodeURIComponent(trip)}`);
  if (view !== null) parts.push(`v=${view}`);
  return parts.length === 0 ? '' : `#${parts.join('&')}`;
}

/**
 * The view a link opens on. A followed bus opens on the map; old links to a line (from when lines
 * lived in the map) open on the lines.
 * @param {AppHash} hash - The parsed hash of the link.
 * @returns {AppView | null} The view to show.
 */
export function openingView({ line, trip, view }: AppHash): AppView | null {
  if (trip !== null) return 'mapa';
  if (line !== null && (view === null || view === 'mapa')) return 'lineas';
  return view;
}

function parseView(value: string | null): AppView | null {
  const view = value?.trim().toLowerCase();
  return APP_VIEWS.find((candidate) => candidate === view) ?? null;
}

function nonEmpty(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
