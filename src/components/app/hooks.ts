// Small hooks shared by the app screens.
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

import { startPolling } from '@/lib/polling';
import type { StopArrivalsResponse } from '@/pages/api/parada/[id]';

/** Same breakpoint as Tailwind's `lg:`: the desktop layout with the map always visible. */
export const DESKTOP_QUERY = '(min-width: 64rem)';
const ARRIVALS_REFRESH_MS = 15_000;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => {
        media.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Whether the element is on screen; boards off screen stop polling. */
export function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry?.isIntersecting ?? true);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, inView];
}

export type StopArrivals = {
  data: StopArrivalsResponse | null;
  /** The last request failed; data, if any, is the last one received. */
  failed: boolean;
  /** Epoch seconds of the last successful response. */
  receivedAt: number | null;
};

const NO_ARRIVALS: StopArrivals = { data: null, failed: false, receivedAt: null };

type StopFeed = {
  state: StopArrivals;
  listeners: Set<(state: StopArrivals) => void>;
  stop: () => void;
  /** Asks again now, outside the 15 s rhythm. */
  refresh: () => void;
};
// One poll per stop, shared by every board and row that follows it.
const stopFeeds = new Map<string, StopFeed>();

/**
 * Follows the official arrivals of one stop, refreshed every 15 s while the tab is visible.
 * @param {(state: StopArrivals) => void} listener - Gets the latest state now and after each poll.
 * @returns {() => void} Unsubscribes; the poll stops with its last subscriber.
 */
function subscribeStopArrivals(
  stopId: string,
  listener: (state: StopArrivals) => void,
): () => void {
  const feed = stopFeeds.get(stopId) ?? startStopFeed(stopId);
  feed.listeners.add(listener);
  listener(feed.state);
  return () => {
    feed.listeners.delete(listener);
    if (feed.listeners.size > 0) return;
    feed.stop();
    stopFeeds.delete(stopId);
  };
}

function startStopFeed(stopId: string): StopFeed {
  const feed: StopFeed = {
    state: NO_ARRIVALS,
    listeners: new Set(),
    stop: () => undefined,
    refresh: () => undefined,
  };
  const update = (state: StopArrivals): void => {
    feed.state = state;
    for (const listener of feed.listeners) listener(state);
  };
  stopFeeds.set(stopId, feed);
  const load = async (signal: AbortSignal): Promise<void> => {
    try {
      const response = await fetch(`/api/parada/${encodeURIComponent(stopId)}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      // Own endpoint with a typed contract; not validated here to keep Zod out of the bundle.
      const data = (await response.json()) as StopArrivalsResponse;
      update({ data, failed: false, receivedAt: Date.now() / 1000 });
    } catch {
      if (signal.aborted) return;
      update({ ...feed.state, failed: true });
    }
  };
  feed.refresh = () => {
    void load(new AbortController().signal);
  };
  feed.stop = startPolling(load, ARRIVALS_REFRESH_MS);
  return feed;
}

/** Asks for a stop's arrivals again now (the "Reintentar" of its board). */
export function refreshStopArrivals(stopId: string): void {
  stopFeeds.get(stopId)?.refresh();
}

/**
 * Official arrivals of one stop while `enabled` (e.g. while its board is on screen).
 * @param {string | null} stopId - Stop to follow; null to follow none.
 * @returns {StopArrivals} The latest response and whether the last request failed.
 */
export function useStopArrivals(stopId: string | null, enabled = true): StopArrivals {
  const [state, setState] = useState<StopArrivals & { stopId: string | null }>({
    stopId,
    ...NO_ARRIVALS,
  });
  useEffect(() => {
    if (stopId === null || !enabled) return;
    return subscribeStopArrivals(stopId, (next) => {
      setState({ stopId, ...next });
    });
  }, [stopId, enabled]);
  // A different stop never shows the previous stop's arrivals.
  return state.stopId === stopId ? state : NO_ARRIVALS;
}

export type LocationPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

/** The geolocation permission, without asking for it (Permissions API, when available). */
export function useLocationPermission(): LocationPermission {
  const [permission, setPermission] = useState<LocationPermission>('unknown');
  useEffect(() => {
    if (!('permissions' in navigator)) return;
    let status: PermissionStatus | null = null;
    const update = (): void => {
      if (status) setPermission(status.state);
    };
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        status = result;
        update();
        result.addEventListener('change', update);
      })
      .catch(() => undefined);
    return () => {
      status?.removeEventListener('change', update);
    };
  }, []);
  return permission;
}

/** navigator.onLine, kept up to date. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('online', onChange);
      window.addEventListener('offline', onChange);
      return () => {
        window.removeEventListener('online', onChange);
        window.removeEventListener('offline', onChange);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
