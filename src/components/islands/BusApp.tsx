import { ChevronLeft, LocateFixed, MapPin, Minus, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '@/components/ui/button';
import { EMPTY_HASH, formatHash, type AppView } from '@/domain/appHash';
import type { Tracker } from '@/domain/busPosition';
import { dataStatus, hasGps, staleSeconds, type LiveFeed } from '@/domain/dataStatus';
import {
  FAVORITES_STORAGE_KEY,
  parseFavorites,
  parseRecentStops,
  pushRecent,
  RECENT_STOPS_STORAGE_KEY,
  toggleFavorite,
} from '@/domain/favorites';
import {
  ingestVehicles,
  liveBuses,
  plannerTrips,
  scheduledBuses,
  tripBus,
  type BusView,
  type FleetContext,
  type LoadedDay,
} from '@/domain/fleet';
import { nearestStops } from '@/domain/geo';
import { stopsByIds, type Network, type NetworkStop } from '@/domain/network';
import type { LonLat } from '@/domain/pathGeometry';
import { planTrip, transferNeighbours, type BusLeg } from '@/domain/planner';
import { dayType } from '@/domain/lineSummary';
import { localGtfsDate } from '@/domain/serviceTime';
import { TIME_ZONE } from '@/domain/timeFormat';
import { GEOLOCATION_MESSAGES, getPosition, type GeolocationError } from '@/lib/geolocation';
import { startPolling } from '@/lib/polling';
import { readStorage, subscribeStorage, writeStorage } from '@/lib/storage';
import { cn } from '@/lib/utils';
import type { VehiclesResponse } from '@/pages/api/vehiculos';

import {
  Attribution,
  BottomNav,
  FOCUS,
  MapSheet,
  Screen,
  ScreenHeader,
  SyncPill,
  Toast,
  TopBar,
  TopNav,
  type Tab,
} from '../app/chrome';
import { loadDays, loadNetwork, loadNextDay } from '../app/data';
import HomeScreen from '../app/HomeScreen';
import { DESKTOP_QUERY, useLocationPermission, useMediaQuery, useOnline } from '../app/hooks';
import LineSheet from '../app/LineSheet';
import { BusPanel, LinesPanel, PlanMapPanel } from '../app/MapPanels';
import {
  createMapView,
  focusOf,
  linePoints,
  planDrawing,
  type MapView,
  type Theme,
} from '../app/mapView';
import NearbyScreen, { type Nearby } from '../app/NearbyScreen';
import { ErrorNotice } from '../app/notices';
import Planner, {
  MY_LOCATION,
  optionKey,
  type Plan,
  type PlanEnd,
  type PlanPoint,
} from '../app/PlannerScreen';
import { InstallOption, UpdateNotice, useAppUpdate } from '../app/pwa';
import SearchScreen from '../app/SearchScreen';
import StopScreen from '../app/StopScreen';
import { useHashNav, type Nav } from '../app/useHashNav';

// The feed is regenerated every ~11 s and the API is cached 10 s at the CDN.
const FEED_INTERVAL_MS = 10_000;
/** Buses glide while the map is on screen; otherwise a slow tick keeps "can I follow it" fresh. */
const FRAME_INTERVAL_MS = 200;
const IDLE_FRAME_INTERVAL_MS = 1000;
/** A shared bus link waits this long for its bus to show up. */
const PENDING_TRIP_SECONDS = 20;
/** Planner options follow the clock at this pace, so no departure already gone is offered. */
const PLAN_REFRESH_SECONDS = 60;
// Long enough to read a sentence with an instruction in it, e.g. what to do next.
const TOAST_MS = 7000;
const THEME_STORAGE_KEY = 'corbus.theme';
/** A square icon button over the map (zoom, locate), sized for a thumb. */
const MAP_CONTROL = cn(
  'flex size-11 items-center justify-center text-foreground transition-colors hover:bg-accent focus-visible:ring-inset',
  FOCUS,
);
const VIEW_TITLES: Record<AppView, string> = {
  buscar: 'Buscar',
  ir: 'Cómo ir',
  lineas: 'Líneas',
  mapa: 'Mapa',
  cerca: 'Paradas cercanas',
};
/** Plaza de las Tendillas: where the map opens to pick a stop when the rider's position is unknown. */
const CITY_CENTRE: LonLat = [-4.7792, 37.8847];
const HOME: Nav = { view: null, stop: null, trip: null };
const MAP: Nav = { view: 'mapa', stop: null, trip: null };
const PLANNER: Nav = { view: 'ir', stop: null, trip: null };

type Feed = LiveFeed & { data: VehiclesResponse | null };
/** What the map should frame next, applied once it is visible and knows what covers it. */
type Frame = ({ points: readonly LonLat[]; maxZoom: number } | { stop: NetworkStop }) & {
  /** Whether a bottom sheet will cover the map on phones (so its height is awaited). */
  sheet: boolean;
};

const epochNow = (): number => Date.now() / 1000;
const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
const tabOf = (view: AppView | null): Tab =>
  view === null || view === 'cerca' || view === 'buscar' ? 'paradas' : view;

/** The whole app: stops first, the map on demand. Client-only: all of it is interactive. */
export default function BusApp() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<MapView | null>(null);
  const trackersRef = useRef(new Map<string, Tracker>());
  const busesRef = useRef<BusView[]>([]);
  const tripSinceRef = useRef(epochNow());
  const frameRef = useRef<Frame | null>(null);

  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const online = useOnline();
  const permission = useLocationPermission();
  const update = useAppUpdate();

  const { initial, hash: nav, navigate, goBack } = useHashNav();
  const { line } = nav;
  const [network, setNetwork] = useState<Network | null>(null);
  const [days, setDays] = useState<LoadedDay[]>([]);
  /** Tomorrow's schedule, kept apart from `days`: only a stop's "next bus" at night needs it. */
  const [nextDay, setNextDay] = useState<LoadedDay | null>(null);
  /** The stop a line was opened from, so its sheet opens in that stop's direction. */
  const [lineFocus, setLineFocus] = useState<{ slug: string; stop: number } | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  const [mapRequested, setMapRequested] = useState(false);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [feed, setFeed] = useState<Feed>({ data: null, failed: false, receivedAt: null });
  const [now, setNow] = useState(epochNow);
  const [openedAt] = useState(epochNow);
  const [planTime, setPlanTime] = useState(epochNow);
  const [buses, setBuses] = useState<BusView[]>([]);
  const [followFrom, setFollowFrom] = useState<number | null>(null);
  /** A stop the map was opened for (from its screen), marked and named on the map. */
  const [mapStop, setMapStop] = useState<NetworkStop | null>(null);
  /** The trip end being picked by tapping a stop on the map, if any. */
  const [picking, setPicking] = useState<PlanEnd | null>(null);
  const [lineQuery, setLineQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const [nearby, setNearby] = useState<Nearby | null>(null);
  const [user, setUser] = useState<LonLat | null>(null);
  const [plan, setPlan] = useState<Plan>({ from: null, to: null, selected: null, step: 'options' });
  const [planOnMap, setPlanOnMap] = useState(false);
  /** Until the rider picks or clears an origin, "Cómo ir" starts from where they are. */
  const [autoOrigin, setAutoOrigin] = useState(true);
  const [locating, setLocating] = useState(false);
  /** Why "Cómo ir" could not start from the rider's position (shown under "Desde"). */
  const [originIssue, setOriginIssue] = useState<{ message: string; token: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [frameRequest, setFrameRequest] = useState(0);
  /** Pixels the phone's bottom sheet covers at the bottom of the screen; 0 without a sheet. */
  const [sheetCover, setSheetCover] = useState(0);
  const observeSheet = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const measure = (): void => {
      setSheetCover(Math.round(window.innerHeight - element.getBoundingClientRect().top));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      setSheetCover(0);
    };
  }, []);

  const favoriteStopIds = useStoredIds(FAVORITES_STORAGE_KEY, parseFavorites);
  const recentStopIds = useStoredIds(RECENT_STOPS_STORAGE_KEY, parseRecentStops);

  const context = useMemo<FleetContext | null>(
    () => (network ? { network, days } : null),
    [network, days],
  );
  const gps = hasGps(feed.data, now);
  const status = dataStatus(feed, online, now);
  const sync = {
    // Opened without a connection: say so at once, not after the 30 s that hide a blip.
    stale:
      !online && feed.receivedAt === null
        ? now - openedAt
        : staleSeconds(feed.receivedAt, openedAt, now),
    offline: status?.kind === 'offline',
    onRefresh: () => {
      window.location.reload();
    },
  };
  const selectedRoute =
    line === null ? null : (network?.routes.find((route) => route.slug === line) ?? null);
  const selectedIndex = selectedRoute?.index ?? null;
  // What the map was opened for only lasts while the map is shown.
  if (nav.view !== 'mapa' && (mapStop !== null || planOnMap)) {
    setMapStop(null);
    setPlanOnMap(false);
  }
  // Picking a stop lives on the map (phones) or beside "Cómo ir" (desktop): leaving ends it.
  if (picking !== null && nav.view !== (isDesktop ? 'ir' : 'mapa')) setPicking(null);
  const openStop =
    nav.stop === null ? undefined : network?.stops.find((stop) => stop.id === nav.stop);
  const followedBus = nav.trip === null ? undefined : tripBus(buses, nav.trip);
  const showMapOnPhone = nav.view === 'mapa' && !openStop && !dataFailed;
  const mapVisible = isDesktop || showMapOnPhone;
  const mapReady = mapState === 'ready';

  // Derived, not copied into the plan: it works however "Cómo ir" was opened (tab, link, reload)
  // and follows the position once it is known.
  const planFrom = useMemo<PlanPoint | null>(
    () =>
      plan.from ??
      (autoOrigin && user
        ? { label: MY_LOCATION, position: { lon: user[0], lat: user[1] } }
        : null),
    [plan.from, autoOrigin, user],
  );
  const neighbours = useMemo(() => (network ? transferNeighbours(network.stops) : null), [network]);
  const planOptions = useMemo(() => {
    if (!network || !neighbours || !planFrom || !plan.to) return null;
    return planTrip({
      from: planFrom.position,
      to: plan.to.position,
      now: planTime,
      stops: network.stops,
      trips: plannerTrips(days),
      neighbours,
    });
  }, [network, neighbours, days, planFrom, plan.to, planTime]);
  const selectedOption =
    plan.selected === null
      ? null
      : (planOptions?.find((option) => optionKey(option) === plan.selected) ?? null);
  const planDrawn =
    selectedOption !== null &&
    plan.step === 'steps' &&
    ((nav.view === 'ir' && isDesktop) || (nav.view === 'mapa' && planOnMap));

  // A followed bus that never shows up is let go after a while, counted from when it was opened.
  useEffect(() => {
    tripSinceRef.current = epochNow();
  }, [nav.trip]);

  useEffect(() => {
    loadNetwork()
      .then(setNetwork)
      .catch(() => {
        setDataFailed(true);
      });
  }, []);

  // The clock: ticks every second and moves the planner's time on.
  useEffect(() => {
    let planSlot = Math.floor(epochNow() / PLAN_REFRESH_SECONDS);
    const timer = window.setInterval(() => {
      const time = epochNow();
      setNow(time);
      const slot = Math.floor(time / PLAN_REFRESH_SECONDS);
      if (slot !== planSlot) {
        planSlot = slot;
        setPlanTime(time);
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  // Follow the system theme until the rider picks one.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (): void => {
      if (readStorage(THEME_STORAGE_KEY) === null)
        setTheme(applyTheme(media.matches ? 'dark' : 'light'));
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, []);

  // The schedule files are per service day: load them again when the date changes.
  const today = localGtfsDate(now, TIME_ZONE);
  useEffect(() => {
    if (!network) return;
    loadDays(network, epochNow())
      .then(setDays)
      .catch(() => {
        setDays([]);
      });
  }, [network, today]);

  // Tomorrow's schedule is downloaded only once a stop is open, when it may be needed.
  const stopOpen = nav.stop !== null;
  useEffect(() => {
    if (!network || !stopOpen) return;
    let cancelled = false;
    loadNextDay(network, epochNow())
      .then((loaded) => {
        if (!cancelled) setNextDay(loaded);
      })
      .catch(() => {
        if (!cancelled) setNextDay(null);
      });
    return () => {
      cancelled = true;
    };
  }, [network, stopOpen, today]);

  useEffect(
    () =>
      startPolling(async (signal) => {
        try {
          const response = await fetch('/api/vehiculos', { signal });
          if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
          // Own endpoint with a typed contract; not validated here to keep Zod out of the bundle.
          const data = (await response.json()) as VehiclesResponse;
          setFeed({ data, failed: false, receivedAt: epochNow() });
        } catch {
          if (signal.aborted) return;
          setFeed((previous) => ({ ...previous, failed: true }));
        }
      }, FEED_INTERVAL_MS),
    [],
  );

  useEffect(() => {
    if (!context || !feed.data) return;
    trackersRef.current = ingestVehicles(
      trackersRef.current,
      feed.data.vehicles,
      context,
      epochNow(),
    );
  }, [context, feed.data]);

  // The map loads the first time it is shown (always on desktop), never before; then it stays.
  if (mapVisible && !mapRequested) setMapRequested(true);

  // The map was hidden while another screen was shown: it must measure itself again.
  useEffect(() => {
    if (mapReady && mapVisible) viewRef.current?.resize();
  }, [mapReady, mapVisible, isDesktop]);

  useEffect(() => {
    if (mapReady) viewRef.current?.setTheme(theme);
  }, [mapReady, theme]);

  useEffect(() => {
    if (mapReady) viewRef.current?.setSelectedLine(selectedIndex);
  }, [mapReady, selectedIndex]);

  useEffect(() => {
    if (!mapReady) return;
    viewRef.current?.setSelectedStop(openStop ?? mapStop);
    if (openStop && isDesktop) viewRef.current?.showStop(openStop);
  }, [mapReady, openStop, mapStop, isDesktop]);

  useEffect(() => {
    if (mapReady) viewRef.current?.setUser(user);
  }, [mapReady, user]);

  // On phones the sheet covers the bottom of the map: keep what the map frames above it.
  useEffect(() => {
    if (!mapReady) return;
    const update = (): void => {
      viewRef.current?.setPadding(
        isDesktop
          ? { top: 0, bottom: 0, left: 0, right: 0 }
          : { top: 64, bottom: sheetCover > 0 ? sheetCover : 80, left: 0, right: 0 },
      );
    };
    update();
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
    };
  }, [mapReady, isDesktop, sheetCover]);

  // A pending framing waits until the map is on screen, sized and padded for the sheet.
  useEffect(() => {
    const view = viewRef.current;
    const frame = frameRef.current;
    if (!mapReady || !mapVisible || !view || !frame) return;
    if (!isDesktop && frame.sheet && sheetCover === 0) return;
    frameRef.current = null;
    view.resize();
    if ('stop' in frame) view.showStop(frame.stop);
    else view.fit(frame.points, frame.maxZoom);
  }, [mapReady, mapVisible, isDesktop, frameRequest, sheetCover]);

  useEffect(() => {
    if (!mapReady || !network) return;
    viewRef.current?.setPlan(
      planDrawn && planFrom && plan.to
        ? planDrawing(selectedOption.legs, planFrom.position, plan.to.position, network)
        : null,
    );
  }, [mapReady, network, planDrawn, selectedOption, planFrom, plan.to]);

  // A followed bus that never shows up (or leaves the feed) is let go: back to where it was
  // opened from, with a word, instead of leaving the rider on a bare map.
  const onTripLost = useEffectEvent(() => {
    goBack(HOME);
    setToast('Ese autobús ya no aparece. Se puede elegir otro desde la parada.');
  });

  // Frame loop: buses glide on the map; React gets a snapshot every second.
  const followedTrip = nav.trip;
  useEffect(() => {
    if (!context) return;
    let lastSnapshot = 0;
    const frame = (): void => {
      const time = epochNow();
      const all =
        gps && feed.data
          ? liveBuses(trackersRef.current, feed.data.vehicles, context, time)
          : scheduledBuses(context, time);
      busesRef.current = all;
      const bus = followedTrip === null ? undefined : tripBus(all, followedTrip);
      const shown =
        bus !== undefined
          ? [bus]
          : selectedIndex !== null
            ? all.filter((each) => each.route === selectedIndex)
            : all;
      viewRef.current?.setBuses(shown, bus?.key ?? null, planDrawn);
      viewRef.current?.setFocus(bus ? focusOf(bus, context.network) : null);
      if (time - lastSnapshot < 1) return;
      lastSnapshot = time;
      setBuses(all);
      if (
        followedTrip !== null &&
        all.length > 0 &&
        !bus &&
        time - tripSinceRef.current > PENDING_TRIP_SECONDS
      ) {
        tripSinceRef.current = Number.POSITIVE_INFINITY;
        onTripLost();
      }
    };
    frame();
    const timer = window.setInterval(
      frame,
      mapVisible ? FRAME_INTERVAL_MS : IDLE_FRAME_INTERVAL_MS,
    );
    return () => {
      window.clearInterval(timer);
    };
  }, [context, gps, feed.data, followedTrip, selectedIndex, planDrawn, mapVisible]);

  useEffect(() => {
    if (toast === null) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast]);

  // Actions.

  const requestFrame = (frame: Frame): void => {
    frameRef.current = frame;
    setFrameRequest((count) => count + 1);
  };

  const showTab = (tab: Tab): void => {
    setPlanOnMap(false);
    if (tab === 'ir') enterPlanner();
    else navigate({ ...HOME, view: tab === 'paradas' ? null : tab });
  };

  const showStop = (index: number): void => {
    const stop = network?.stops[index];
    if (!stop) return;
    saveIds(RECENT_STOPS_STORAGE_KEY, pushRecent(recentStopIds, stop.id));
    // A stop opened from the map keeps the map tab underneath; on phones the stop screen covers it.
    navigate({ view: nav.view, stop: stop.id, trip: null, line: nav.line });
  };

  const openBus = (key: string, from: number | null = null): void => {
    const bus = busesRef.current.find((candidate) => candidate.key === key);
    if (!bus?.trip) {
      setToast('No se conoce el recorrido de este autobús.');
      return;
    }
    setFollowFrom(from);
    navigate({ ...MAP, trip: bus.trip.id });
    if (network) {
      requestFrame({
        points: bus.trip.stops.flatMap((index) => {
          const stop = network.stops[index];
          return stop ? [[stop.lon, stop.lat] as const] : [];
        }),
        maxZoom: 16,
        sheet: true,
      });
    }
  };

  const canFollow = (tripId: string): boolean => tripBus(buses, tripId, true) !== undefined;
  const followTrip = (tripId: string, from: number | null): void => {
    const bus = tripBus(busesRef.current, tripId, true);
    if (bus) openBus(bus.key, from);
    else setToast('Ese autobús aún no envía su posición.');
  };

  const setPoint = (end: PlanEnd, point: PlanPoint | null): void => {
    if (end === 'from') {
      setAutoOrigin(false);
      if (point) setOriginIssue(null);
    }
    setPlan((previous) => ({ ...previous, [end]: point, selected: null, step: 'options' }));
    setPlanTime(epochNow());
  };

  const showLine = (slug: string, stopIndex?: number): void => {
    setLineFocus(stopIndex === undefined ? null : { slug, stop: stopIndex });
    navigate({ ...HOME, view: 'lineas', line: slug });
    // Only the desktop shows a line on the map; phones show the line's screen.
    if (network && isDesktop) {
      requestFrame({ points: linePoints(network, slug), maxZoom: 15, sheet: false });
    }
  };
  const clearLine = (): void => {
    navigate({ ...nav, line: null }, 'replace');
  };

  const toggleTheme = (): void => {
    const next = theme === 'dark' ? 'light' : 'dark';
    writeStorage(THEME_STORAGE_KEY, next);
    setTheme(applyTheme(next));
  };

  const applyPosition = (position: GeolocationPosition | GeolocationError): LonLat | null => {
    if (typeof position === 'string') {
      setNearby({ status: position });
      return null;
    }
    const here = { lat: position.coords.latitude, lon: position.coords.longitude };
    if (network) setNearby({ status: 'done', stops: nearestStops(network.stops, here) });
    setUser([here.lon, here.lat]);
    return [here.lon, here.lat];
  };

  const locate = async (): Promise<LonLat | null> => {
    setNearby({ status: 'locating' });
    return applyPosition(await getPosition());
  };

  const showNearby = (): void => {
    navigate({ ...HOME, view: 'cerca' });
    if (nearby?.status !== 'done') void locate();
  };

  // With the permission already granted, "Paradas cercanas" fills in on its own (no prompt).
  const onPositionKnown = useEffectEvent((position: GeolocationPosition | GeolocationError) => {
    if (nearby === null) applyPosition(position);
  });
  useEffect(() => {
    if (permission !== 'granted' || !network) return;
    void getPosition().then(onPositionKnown);
  }, [permission, network]);

  const locatePoint = async (end: PlanEnd): Promise<void> => {
    setLocating(true);
    const position = await getPosition();
    setLocating(false);
    if (typeof position === 'string') {
      if (end === 'from') {
        const message = GEOLOCATION_MESSAGES[position];
        setOriginIssue((previous) => ({ message, token: (previous?.token ?? 0) + 1 }));
      } else setToast(GEOLOCATION_MESSAGES[position]);
      return;
    }
    const here = { lat: position.coords.latitude, lon: position.coords.longitude };
    setUser([here.lon, here.lat]);
    setPoint(end, { label: MY_LOCATION, position: here });
  };

  const enterPlanner = (): void => {
    navigate(PLANNER);
  };

  /** Opens the map to tap the stop for one end of the trip, near the rider (or the centre). */
  const pickOnMap = (end: PlanEnd): void => {
    setPicking(end);
    if (!isDesktop) navigate(MAP);
    requestFrame({ points: [user ?? CITY_CENTRE], maxZoom: 16, sheet: false });
  };

  const planTo = (stop: { id: string; name: string; lat: number; lon: number }): void => {
    setPoint('to', { label: stop.name, position: stop, stopId: stop.id });
    enterPlanner();
    // The tap that asked for directions also justifies the browser's location prompt: the trip
    // starts from where the rider is, without a form to fill in first.
    if (planFrom === null && permission !== 'denied') void locatePoint('from');
  };

  const share = (state: Partial<Nav>, title: string): void => {
    const url = `${window.location.origin}/${formatHash({ ...EMPTY_HASH, ...state })}`;
    void shareLink(url, title, setToast);
  };

  const showUserOnMap = async (): Promise<void> => {
    if (user) {
      viewRef.current?.showUser(user);
      return;
    }
    setNearby({ status: 'locating' });
    const position = await getPosition();
    const here = applyPosition(position);
    if (here) viewRef.current?.showUser(here);
    else if (typeof position === 'string') setToast(GEOLOCATION_MESSAGES[position]);
  };

  // The map is created once; its taps reach the latest handlers through these events.
  const onMapBus = useEffectEvent((key: string) => {
    openBus(key);
  });
  const onMapStop = useEffectEvent((index: number) => {
    const stop = network?.stops[index];
    if (picking !== null && stop) {
      setPoint(picking, { label: stop.name, position: stop, stopId: stop.id });
      setPicking(null);
      if (!isDesktop) goBack(PLANNER);
      return;
    }
    showStop(index);
  });
  useEffect(() => {
    const container = containerRef.current;
    if (!network || !container || !mapRequested) return;
    let view: MapView | null = null;
    let cancelled = false;
    createMapView(container, network, currentTheme(), {
      onBus: (key) => {
        onMapBus(key);
      },
      onStop: (index) => {
        onMapStop(index);
      },
    })
      .then((created) => {
        if (cancelled) {
          created.destroy();
          return;
        }
        view = created;
        viewRef.current = created;
        setMapState('ready');
        // A shared link with a line opens framed on it.
        if (initial.line !== null && frameRef.current === null) {
          frameRef.current = {
            points: linePoints(network, initial.line),
            maxZoom: 15,
            sheet: true,
          };
          setFrameRequest((count) => count + 1);
        }
      })
      .catch(() => {
        setMapState('failed');
      });
    return () => {
      cancelled = true;
      view?.destroy();
      viewRef.current = null;
      setMapState('loading');
    };
  }, [network, mapRequested, initial]);

  // Derived view data.

  const todayDay = days.find((day) => day.date === today);
  const servedToday = useMemo(
    () => (todayDay ? new Set(todayDay.schedule.trips.map((trip) => trip.route)) : null),
    [todayDay],
  );
  const alerts = feed.data?.alerts ?? [];
  const tab = tabOf(nav.view);

  // Title and focus follow the screen, so screen readers announce where the rider is.
  const screenKey = `${nav.view ?? 'paradas'}|${nav.stop ?? ''}|${nav.trip ?? ''}|${line ?? ''}|${plan.step}`;
  const title = openStop
    ? `${openStop.name} · Parada ${openStop.id}`
    : nav.view === 'lineas' && selectedRoute
      ? `Línea ${selectedRoute.shortName} · ${selectedRoute.longName}`
      : nav.view === null
        ? 'Paradas'
        : VIEW_TITLES[nav.view];
  useEffect(() => {
    document.title =
      nav.view === null && !openStop
        ? 'CorBus · Autobuses de Córdoba en directo'
        : `${title} · CorBus`;
  }, [title, nav.view, openStop]);
  const firstScreenRef = useRef(true);
  useEffect(() => {
    if (firstScreenRef.current) {
      firstScreenRef.current = false;
      return;
    }
    const main = document.getElementById('contenido');
    // A new screen starts at its top, not where the previous one was scrolled.
    main?.scrollTo({ top: 0 });
    main?.focus({ preventScroll: true });
  }, [screenKey]);

  /** The map was opened for something (a stop, a bus, a trip): back to where that was. */
  const mapForSomething = nav.trip !== null || planOnMap || mapStop !== null || picking !== null;
  const leaveMap = (): void => {
    goBack(HOME);
  };

  // What the map is showing: a bottom sheet on phones, the left panel on desktop.
  const renderMapPanel = (): ReactElement | null => {
    if (!network) return null;
    if (followedBus) {
      return (
        <BusPanel
          bus={followedBus}
          network={network}
          alerts={alerts}
          now={now}
          fromStop={followFrom === null ? null : (network.stops[followFrom] ?? null)}
          onStop={showStop}
          onClose={leaveMap}
        />
      );
    }
    // The bus is being looked for (a shared link, or the feed has not caught up yet).
    if (nav.trip !== null) {
      return (
        <p className="text-base font-semibold" aria-live="polite">
          Buscando el autobús…
          <span className="mt-1 block text-base font-normal text-muted-foreground">
            Si no aparece en unos segundos, se vuelve a la pantalla anterior.
          </span>
        </p>
      );
    }
    if (planOnMap && selectedOption && plan.to) {
      return (
        <PlanMapPanel
          destination={plan.to.label}
          option={selectedOption}
          network={network}
          now={now}
          onSteps={leaveMap}
        />
      );
    }
    return null;
  };
  const mapPanel = renderMapPanel();

  // The "Líneas" tab: every line, or the one picked.
  const renderLines = (): ReactElement | null => {
    if (!network) return null;
    if (selectedRoute) {
      return (
        <LineSheet
          key={selectedRoute.slug}
          route={selectedRoute}
          network={network}
          buses={buses.filter((bus) => bus.route === selectedRoute.index)}
          alerts={alerts.filter((alert) => alert.routeIds.includes(selectedRoute.id))}
          served={servedToday === null || servedToday.has(selectedRoute.index)}
          today={dayType(today)}
          focusStop={lineFocus?.slug === selectedRoute.slug ? lineFocus.stop : undefined}
          now={now}
          onStop={showStop}
          onFollow={(key) => {
            openBus(key);
          }}
          // Phones go back with the screen's header; the desktop panel has no header for it.
          onClose={isDesktop ? clearLine : undefined}
        />
      );
    }
    return (
      <LinesPanel
        network={network}
        query={lineQuery}
        onQuery={setLineQuery}
        selected={line}
        onLine={showLine}
        servedToday={servedToday}
        alerts={alerts}
      />
    );
  };

  // The panel's screen.
  const topBar = (
    <>
      <TopBar {...sync} theme={theme} onTheme={toggleTheme} />
      <TopNav current={tab} onTab={showTab} />
      <UpdateNotice {...update} />
    </>
  );
  const renderScreen = (): ReactNode => {
    if (dataFailed) {
      return (
        <Screen label="Error" header={topBar}>
          <ErrorNotice
            title={
              online
                ? 'No se han podido cargar las paradas y líneas'
                : 'Sin conexión y sin datos guardados'
            }
            text={
              online
                ? 'Puede ser la conexión. Se puede volver a intentar.'
                : 'Las paradas y líneas se descargan con conexión y quedan guardadas para la próxima vez.'
            }
            onRetry={() => {
              window.location.reload();
            }}
          />
        </Screen>
      );
    }
    if (openStop && network) {
      const saved = favoriteStopIds.includes(openStop.id);
      return (
        <StopScreen
          key={openStop.id}
          stop={openStop}
          network={network}
          now={now}
          days={days}
          nextDay={nextDay}
          status={status}
          permission={permission}
          onUser={setUser}
          favorite={saved}
          onFavorite={() => {
            saveIds(FAVORITES_STORAGE_KEY, toggleFavorite(favoriteStopIds, openStop.id));
            setToast(
              saved
                ? 'Parada quitada de las guardadas.'
                : 'Parada guardada. Aparecerá al abrir CorBus.',
            );
          }}
          onPlanTo={() => {
            planTo(openStop);
          }}
          onMap={() => {
            // The desktop map is always there: just bring the stop into view.
            if (!isDesktop) {
              navigate(MAP);
              setMapStop(openStop);
            }
            requestFrame({ stop: openStop, sheet: false });
          }}
          onShare={() => {
            share({ stop: openStop.id }, `Parada ${openStop.id} en CorBus`);
          }}
          onLine={showLine}
          backLabel={nav.view === null ? 'Paradas' : VIEW_TITLES[nav.view]}
          onBack={() => {
            goBack({ ...HOME, view: nav.view });
          }}
        />
      );
    }
    switch (nav.view) {
      case 'buscar':
        return (
          <Screen
            label="Buscar"
            header={
              <ScreenHeader
                backLabel="Paradas"
                onBack={() => {
                  goBack(HOME);
                }}
              />
            }
          >
            <SearchScreen
              network={network}
              query={searchQuery}
              onQuery={setSearchQuery}
              recentStopIds={recentStopIds}
              onStop={showStop}
              onLine={(route) => {
                showLine(route.slug);
              }}
              onPlanTo={planTo}
              onNearby={showNearby}
            />
          </Screen>
        );
      case 'cerca':
        return (
          <Screen
            label="Paradas cercanas"
            header={
              <ScreenHeader
                backLabel="Paradas"
                onBack={() => {
                  goBack(HOME);
                }}
              />
            }
          >
            <NearbyScreen
              nearby={nearby}
              network={network}
              now={now}
              onStop={showStop}
              onSearch={() => {
                navigate({ ...HOME, view: 'buscar' });
              }}
              onRetry={() => void locate()}
            />
          </Screen>
        );
      case 'ir':
        if (!network) {
          return (
            <Screen label="Cómo ir" header={topBar}>
              <p className="text-base text-muted-foreground">Cargando paradas y líneas…</p>
            </Screen>
          );
        }
        return (
          <Planner
            fields={{
              network,
              from: planFrom,
              to: plan.to,
              favoriteStops: stopsByIds(network.stops, favoriteStopIds),
              locating,
              originIssue,
              onPoint: setPoint,
              onMyLocation: (end) => void locatePoint(end),
              onPickOnMap: pickOnMap,
              onSwap: () => {
                setAutoOrigin(false);
                setPlan((previous) => ({
                  ...previous,
                  from: previous.to,
                  to: planFrom,
                  selected: null,
                  step: 'options',
                }));
              },
            }}
            step={plan.step}
            options={planOptions}
            option={selectedOption}
            now={now}
            header={topBar}
            onSelect={(key) => {
              setPlan((previous) => ({ ...previous, selected: key, step: 'steps' }));
            }}
            onOptions={() => {
              setPlan((previous) => ({ ...previous, step: 'options' }));
            }}
            canFollow={canFollow}
            onFollow={(leg: BusLeg) => {
              followTrip(leg.trip.id, leg.trip.stops[leg.board] ?? null);
            }}
            onMap={() => {
              // The desktop map already draws the chosen option: just bring it into view.
              if (!isDesktop) {
                setPlanOnMap(true);
                navigate(MAP);
              }
              if (planFrom && plan.to && selectedOption) {
                const drawing = planDrawing(
                  selectedOption.legs,
                  planFrom.position,
                  plan.to.position,
                  network,
                );
                requestFrame({
                  points: [drawing.from, drawing.to, ...drawing.legs.flatMap((leg) => leg.points)],
                  maxZoom: 16,
                  sheet: true,
                });
              }
            }}
          />
        );
      case 'lineas':
        if (selectedRoute && !isDesktop) {
          return (
            <Screen
              label={`Línea ${selectedRoute.shortName}`}
              header={
                <ScreenHeader
                  backLabel={lineFocus?.slug === selectedRoute.slug ? 'Parada' : 'Líneas'}
                  onBack={() => {
                    goBack({ ...HOME, view: 'lineas' });
                  }}
                />
              }
            >
              {renderLines()}
            </Screen>
          );
        }
        return (
          <Screen label="Líneas" header={topBar}>
            {renderLines() ?? (
              <p className="text-base text-muted-foreground">Cargando paradas y líneas…</p>
            )}
            <Attribution className="mt-2" />
            <InstallOption />
          </Screen>
        );
      case 'mapa':
        // Phones show the map itself (with this panel as a sheet); this is the desktop panel.
        return (
          <Screen label="Mapa" header={topBar}>
            <h1 className="sr-only">Mapa</h1>
            {isDesktop &&
              (mapPanel ?? (
                <p className="text-base text-muted-foreground">
                  Elegir un autobús o una parada en el mapa.
                </p>
              ))}
            <Attribution className="mt-2" />
          </Screen>
        );
      case null:
        return (
          <Screen label="Paradas" header={topBar}>
            <HomeScreen
              network={network}
              now={now}
              status={status}
              favoriteStopIds={favoriteStopIds}
              recentStopIds={recentStopIds}
              alerts={alerts}
              nearby={nearby}
              permission={permission}
              onStop={showStop}
              onNearby={showNearby}
              onSearch={() => {
                navigate({ ...HOME, view: 'buscar' });
              }}
              onLine={showLine}
            />
          </Screen>
        );
    }
  };

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-background">
      <div
        className={cn(
          'relative flex min-w-0 flex-1 flex-col',
          showMapOnPhone && 'hidden',
          'lg:flex lg:w-[26rem] lg:flex-none lg:border-r lg:border-border',
        )}
      >
        {renderScreen()}
      </div>

      {/* MapLibre's CSS sets position: relative on its container, so the wrapper places it. */}
      <div
        className={cn(
          'absolute inset-0',
          !showMapOnPhone && 'hidden',
          'lg:relative lg:block lg:flex-1',
        )}
      >
        <div
          ref={containerRef}
          className="size-full"
          role="region"
          aria-label="Mapa de autobuses de Córdoba"
        />
        {mapState === 'loading' && (
          <p className="absolute top-1/2 left-1/2 -translate-1/2 rounded-full border border-border bg-card px-4 py-2 text-base font-semibold whitespace-nowrap">
            Cargando el mapa…
          </p>
        )}
        {mapState === 'failed' && (
          <div className="absolute inset-x-4 top-20">
            <ErrorNotice
              title="No se ha podido cargar el mapa"
              text="Puede ser la conexión. Se puede volver a intentar."
              onRetry={() => {
                window.location.reload();
              }}
            />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] flex items-start gap-2 lg:hidden">
          {mapForSomething && (
            <Button
              variant="outline"
              className="pointer-events-auto gap-0.5 bg-card pr-3 pl-2 shadow-md"
              onClick={leaveMap}
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
              Volver
            </Button>
          )}
          {mapStop && !mapPanel && (
            <button
              type="button"
              className={cn(
                // Takes the free width and wraps to a second line rather than cutting the name.
                'pointer-events-auto line-clamp-2 min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 py-1.5 text-left text-base leading-tight font-bold shadow-md',
                FOCUS,
              )}
              onClick={() => {
                showStop(mapStop.index);
              }}
            >
              {mapStop.name} · {mapStop.id}
            </button>
          )}
          {!(mapStop && !mapPanel) &&
            (mapPanel === null && picking === null ? (
              <p className="min-w-0 flex-1 self-center rounded-full border border-border bg-card px-3 py-1.5 text-sm leading-tight font-semibold text-pretty shadow-md">
                Tocar un autobús o una parada
              </p>
            ) : (
              <span className="flex-1" />
            ))}
          <span className="pointer-events-auto">
            <SyncPill {...sync} />
          </span>
        </div>
        {picking !== null && (
          <div
            role="status"
            className="absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-10 flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-md lg:top-3 lg:right-auto lg:max-w-sm"
          >
            <MapPin aria-hidden="true" className="size-5 shrink-0" />
            <p className="min-w-0 flex-1 text-base leading-tight font-semibold">
              Elegir la parada {picking === 'to' ? 'de destino' : 'de salida'}
              <span className="block text-sm font-normal text-muted-foreground">
                Las paradas aparecen al acercar el mapa.
              </span>
            </p>
            <Button
              variant="ghost"
              className="hidden lg:inline-flex"
              onClick={() => {
                setPicking(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        )}
        <div
          className={cn(
            'absolute right-3 flex flex-col items-end gap-3',
            mapPanel !== null && !isDesktop
              ? 'hidden'
              : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-10',
          )}
        >
          <div className="flex flex-col overflow-hidden rounded-lg border border-input bg-card shadow-md">
            <button
              type="button"
              aria-label="Acercar"
              className={cn(MAP_CONTROL, 'border-b border-input')}
              onClick={() => viewRef.current?.zoom(1)}
            >
              <Plus aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Alejar"
              className={MAP_CONTROL}
              onClick={() => viewRef.current?.zoom(-1)}
            >
              <Minus aria-hidden="true" className="size-5" />
            </button>
          </div>
          <button
            type="button"
            aria-label="Ver la ubicación actual"
            title="Ver la ubicación actual"
            className={cn(MAP_CONTROL, 'rounded-lg border border-input bg-card shadow-md')}
            onClick={() => void showUserOnMap()}
          >
            <LocateFixed aria-hidden="true" className="size-5" />
          </button>
        </div>
        {!isDesktop && mapPanel !== null && (
          <MapSheet key={`${nav.trip ?? ''}|${String(planOnMap)}`} ref={observeSheet}>
            {mapPanel}
          </MapSheet>
        )}
      </div>

      <BottomNav current={tab} onTab={showTab} />
      <Toast message={toast} />
    </div>
  );
}

/** Ids kept in localStorage (saved or recent stops), following every write. */
function useStoredIds(key: string, parse: (raw: string | null) => string[]): string[] {
  return parse(
    useSyncExternalStore(
      subscribeStorage,
      () => readStorage(key),
      () => null,
    ),
  );
}

function saveIds(key: string, ids: readonly string[]): void {
  writeStorage(key, JSON.stringify(ids));
}

/** Switches the page theme and the browser bar colour; returns the theme for the state. */
function applyTheme(theme: Theme): Theme {
  document.documentElement.dataset.theme = theme;
  const background = getComputedStyle(document.body).backgroundColor;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', background);
  }
  return theme;
}

async function shareLink(
  url: string,
  title: string,
  setToast: (message: string) => void,
): Promise<void> {
  try {
    if ('share' in navigator) {
      await navigator.share({ title, url });
      return;
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(url);
    setToast('Enlace copiado.');
  } catch {
    window.prompt('Enlace para copiar', url);
  }
}
