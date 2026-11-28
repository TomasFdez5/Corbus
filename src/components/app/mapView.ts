// Imperative wrapper around MapLibre: the React app tells it what to show; it owns sources,
// layers and bus icons, and reinstalls them when the theme (and so the basemap style) changes.
import type {
  ExpressionSpecification,
  GeoJSONSource,
  LngLatBoundsLike,
  MapGeoJSONFeature,
  PaddingOptions,
} from 'maplibre-gl';
// Only URLs: the files load with the map. A plain CSS import would be hoisted into the <head>.
import mapCssUrl from 'maplibre-gl/dist/maplibre-gl.css?url';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

import type { BusView } from '@/domain/fleet';
import type { LatLon } from '@/domain/geo';
import type { Network, NetworkStop } from '@/domain/network';
import { slicePath, type LonLat } from '@/domain/pathGeometry';
import type { PlanLeg } from '@/domain/planner';

export type Theme = 'light' | 'dark';

// Positron and Dark are OpenFreeMap's calmest styles: official line colors stand out on them.
const STYLES: Record<Theme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
// The urban core, where most buses run; outlying lines are a pan away.
const CORDOBA_BOUNDS: LngLatBoundsLike = [
  [-4.815, 37.862],
  [-4.75, 37.905],
];
const LOCALE = {
  'AttributionControl.ToggleAttribution': 'Mostrar u ocultar atribución',
  'AttributionControl.MapFeedback': 'Informar de un error en el mapa',
  'Map.Title': 'Mapa de autobuses de Córdoba',
};
const ICON_PIXEL_RATIO = 2;
const ICON_FONT = '800 14px "Hubot Sans Variable", "Mona Sans Variable", system-ui, sans-serif';
/** Buses, stops and the followed bus are easier to hit with a finger in this margin (px). */
const HIT_MARGIN = 10;
const INTERACTIVE_LAYERS = ['buses', 'focus-stops', 'line-stops', 'stops'] as const;

// The few GeoJSON shapes the map uses, typed here: they are a subset of what setData accepts.
type Properties = Record<string, string | number | boolean>;
type Feature =
  | { type: 'Feature'; geometry: { type: 'Point'; coordinates: number[] }; properties: Properties }
  | {
      type: 'Feature';
      geometry: { type: 'LineString'; coordinates: number[][] };
      properties: Properties;
    };
type FeatureCollection = { type: 'FeatureCollection'; features: Feature[] };

export type Focus = {
  /** Path of the followed trip and the bus's distance along it. */
  points: readonly LonLat[];
  done: readonly LonLat[];
  todo: readonly LonLat[];
  color: string;
  stops: readonly { position: LonLat; terminal: boolean; index: number }[];
};

export type PlanDrawing = {
  legs: readonly { kind: 'walk' | 'bus'; points: readonly LonLat[]; color: string }[];
  from: LonLat;
  to: LonLat;
};

export type MapViewCallbacks = {
  onBus: (key: string) => void;
  onStop: (stopIndex: number) => void;
};

export type MapView = {
  setTheme: (theme: Theme) => void;
  /** Draws one line alone (route index), or every line with null. */
  setSelectedLine: (route: number | null) => void;
  setBuses: (buses: readonly BusView[], followed: string | null, dimmed: boolean) => void;
  setFocus: (focus: Focus | null) => void;
  setSelectedStop: (stop: NetworkStop | null) => void;
  setUser: (position: LonLat | null) => void;
  setPlan: (plan: PlanDrawing | null) => void;
  fit: (points: readonly LonLat[], maxZoom: number) => void;
  showStop: (stop: NetworkStop) => void;
  /** Centres the map on the rider. */
  showUser: (position: LonLat) => void;
  /** One zoom level in (1) or out (-1), for the map's buttons. */
  zoom: (direction: 1 | -1) => void;
  setPadding: (padding: PaddingOptions) => void;
  /** The container changed size (e.g. it was hidden while another screen was shown). */
  resize: () => void;
  destroy: () => void;
};

/** Every point of the paths of a line, to frame it. */
export function linePoints(network: Network, slug: string): LonLat[] {
  const route = network.routes.find((candidate) => candidate.slug === slug);
  return route?.shapes.flatMap((id) => network.shapes.get(id)?.points ?? []) ?? [];
}

/** What the map highlights for a followed bus: its path, split at the bus, and its stops. */
export function focusOf(bus: BusView, network: Network): Focus | null {
  const path = bus.trip?.path == null ? undefined : network.paths[bus.trip.path];
  const shape = path && network.shapes.get(path.shapeId);
  const route = network.routes[bus.route];
  if (!bus.trip || !path || !shape || !route || bus.distance === null) return null;
  const first = path.stopDistances[0] ?? 0;
  const last = path.stopDistances.at(-1) ?? shape.distances.at(-1) ?? 0;
  const lastStop = bus.trip.stops.length - 1;
  return {
    points: shape.points,
    done: slicePath(shape.points, shape.distances, first, bus.distance),
    todo: slicePath(shape.points, shape.distances, bus.distance, last),
    color: route.color,
    stops: bus.trip.stops.flatMap((index, position) => {
      const stop = network.stops[index];
      return stop
        ? [
            {
              position: [stop.lon, stop.lat] as const,
              terminal: position === 0 || position === lastStop,
              index,
            },
          ]
        : [];
    }),
  };
}

/** The legs of a planned trip as lines on the map; bus legs follow their shape when known. */
export function planDrawing(
  legs: readonly PlanLeg[],
  from: LatLon,
  to: LatLon,
  network: Network,
): PlanDrawing {
  const position = (point: LatLon): LonLat => [point.lon, point.lat];
  return {
    from: position(from),
    to: position(to),
    legs: legs.map((leg) => {
      if (leg.kind === 'walk') {
        return { kind: 'walk', points: [position(leg.from), position(leg.to)], color: '' };
      }
      const path = leg.trip.path === null ? undefined : network.paths[leg.trip.path];
      const shape = path && network.shapes.get(path.shapeId);
      const points =
        path && shape
          ? slicePath(
              shape.points,
              shape.distances,
              path.stopDistances[leg.board] ?? 0,
              path.stopDistances[leg.alight] ?? 0,
            )
          : leg.trip.stops.slice(leg.board, leg.alight + 1).flatMap((index) => {
              const stop = network.stops[index];
              return stop ? [position(stop)] : [];
            });
      return { kind: 'bus', points, color: network.routes[leg.trip.route]?.color ?? '' };
    }),
  };
}

/** Loads MapLibre and creates the map. Rejects if MapLibre cannot be loaded. */
export async function createMapView(
  container: HTMLElement,
  network: Network,
  theme: Theme,
  callbacks: MapViewCallbacks,
): Promise<MapView> {
  if (!document.querySelector(`link[href="${mapCssUrl}"]`)) {
    document.head.append(
      Object.assign(document.createElement('link'), { rel: 'stylesheet', href: mapCssUrl }),
    );
  }
  const maplibre = await import('maplibre-gl');
  // MapLibre looks for its worker next to its own module, which the bundler renames.
  maplibre.setWorkerUrl(workerUrl);
  await document.fonts.load(ICON_FONT).catch(() => []);

  const map = new maplibre.Map({
    container,
    style: STYLES[theme],
    bounds: CORDOBA_BOUNDS,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    locale: LOCALE,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // `load` fires once; `loaded()` turns false again whenever tiles are loading, so it cannot tell.
  let firstLoadDone = false;
  map.once('load', () => {
    firstLoadDone = true;
  });

  // Everything the layers show, so they can be rebuilt after a style change.
  const state = {
    selected: null as number | null,
    buses: emptyCollection(),
    focus: null as Focus | null,
    stop: null as NetworkStop | null,
    user: null as LonLat | null,
    plan: null as PlanDrawing | null,
    dimmed: false,
  };
  let colors = readColors(container);

  const source = (id: string): GeoJSONSource | undefined => map.getSource<GeoJSONSource>(id);
  const setSource = (id: string, data: FeatureCollection): void => {
    void source(id)?.setData(data);
  };

  const install = (): void => {
    colors = readColors(container);
    const add = (id: string, image: ImageData): void => {
      map.addImage(id, image, { pixelRatio: ICON_PIXEL_RATIO });
    };
    for (const route of network.routes) {
      const id = `bus-${String(route.index)}`;
      const marker = { code: route.shortName, color: route.color, text: route.textColor };
      add(id, busIcon({ ...marker, colors, variant: 'live' }));
      add(`${id}-scheduled`, busIcon({ ...marker, colors, variant: 'scheduled' }));
      add(`${id}-followed`, busIcon({ ...marker, colors, variant: 'followed' }));
    }
    const unknown = { code: '?', color: colors.neutral, text: colors.surface, colors };
    add('bus-unknown', busIcon({ ...unknown, variant: 'live' }));
    add('bus-unknown-scheduled', busIcon({ ...unknown, variant: 'scheduled' }));
    add('bus-unknown-followed', busIcon({ ...unknown, variant: 'followed' }));
    map.addSource('routes', { type: 'geojson', data: routesData(network) });
    map.addLayer({
      id: 'routes',
      type: 'line',
      source: 'routes',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': routeWidth(false),
        'line-opacity': 0.35,
      },
    });
    for (const id of [
      'focus',
      'plan',
      'line-stops',
      'focus-stops',
      'selected-stop',
      'user',
      'buses',
    ]) {
      map.addSource(id, { type: 'geojson', data: emptyCollection() });
    }
    map.addLayer({
      id: 'focus',
      type: 'line',
      source: 'focus',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'done'], 4, 6],
        'line-opacity': ['case', ['get', 'done'], 0.35, 0.95],
      },
    });
    map.addLayer({
      id: 'plan-walk',
      type: 'line',
      source: 'plan',
      filter: ['==', ['get', 'kind'], 'walk'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': colors.foreground, 'line-width': 3, 'line-dasharray': [0.5, 2] },
    });
    map.addLayer({
      id: 'plan-bus',
      type: 'line',
      source: 'plan',
      filter: ['==', ['get', 'kind'], 'bus'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 6 },
    });
    map.addLayer({
      id: 'plan-ends',
      type: 'circle',
      source: 'plan',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 8,
        'circle-color': colors.foreground,
        'circle-stroke-width': 3,
        'circle-stroke-color': colors.surface,
      },
    });
    map.addSource('stops', { type: 'geojson', data: stopsData(network.stops) });
    map.addLayer({
      id: 'stops',
      type: 'circle',
      source: 'stops',
      minzoom: 15,
      paint: {
        'circle-radius': 5,
        'circle-color': colors.surface,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': colors.outline,
      },
    });
    map.addLayer({
      id: 'line-stops',
      type: 'circle',
      source: 'line-stops',
      minzoom: 13,
      paint: {
        'circle-radius': 4.5,
        'circle-color': colors.surface,
        'circle-stroke-width': 2,
        'circle-stroke-color': ['get', 'color'],
      },
    });
    map.addLayer({
      id: 'focus-stops',
      type: 'circle',
      source: 'focus-stops',
      paint: {
        'circle-radius': ['case', ['get', 'terminal'], 7, 5],
        'circle-color': colors.surface,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': ['get', 'color'],
      },
    });
    map.addLayer({
      id: 'selected-stop',
      type: 'circle',
      source: 'selected-stop',
      paint: {
        'circle-radius': ['get', 'radius'],
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-width': 3,
        'circle-stroke-color': ['get', 'color'],
      },
    });
    map.addLayer({
      id: 'user',
      type: 'circle',
      source: 'user',
      paint: {
        'circle-radius': 8,
        'circle-color': colors.live,
        'circle-stroke-width': 3,
        'circle-stroke-color': colors.surface,
      },
    });
    map.addLayer({
      id: 'buses',
      type: 'symbol',
      source: 'buses',
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-size': busSize(),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'symbol-sort-key': ['get', 'order'],
      },
      paint: { 'icon-opacity': ['case', ['get', 'dim'], 0.4, 1] },
    });
    applyAll();
  };

  const applyAll = (): void => {
    applySelection();
    setSource('buses', state.buses);
    applyFocus();
    applyStop();
    setSource('user', state.user ? pointCollection([state.user]) : emptyCollection());
    applyPlan();
  };

  const applySelection = (): void => {
    if (!map.getLayer('routes')) return;
    const selected = state.selected;
    map.setFilter('routes', selected === null ? null : ['==', ['get', 'route'], selected]);
    map.setPaintProperty('routes', 'line-width', routeWidth(selected !== null));
    map.setPaintProperty('routes', 'line-opacity', selected === null ? 0.4 : 0.9);
    const color = selected === null ? undefined : network.routes[selected]?.color;
    const lineStops =
      selected === null || color === undefined
        ? []
        : network.stops
            .filter((stop) => stop.routes.includes(selected))
            .map((stop) => stopFeature(stop, { color }));
    setSource('line-stops', { type: 'FeatureCollection', features: lineStops });
    applyStopsVisibility();
  };

  const applyStopsVisibility = (): void => {
    if (!map.getLayer('stops')) return;
    const busy = state.selected !== null || state.focus !== null || state.plan !== null;
    map.setLayoutProperty('stops', 'visibility', busy ? 'none' : 'visible');
    map.setLayoutProperty('routes', 'visibility', state.focus || state.plan ? 'none' : 'visible');
    map.setLayoutProperty(
      'line-stops',
      'visibility',
      state.focus || state.plan ? 'none' : 'visible',
    );
  };

  const applyFocus = (): void => {
    const focus = state.focus;
    setSource(
      'focus',
      focus
        ? {
            type: 'FeatureCollection',
            features: [
              lineFeature(focus.done, { color: focus.color, done: true }),
              lineFeature(focus.todo, { color: focus.color, done: false }),
            ],
          }
        : emptyCollection(),
    );
    setSource(
      'focus-stops',
      focus
        ? {
            type: 'FeatureCollection',
            features: focus.stops.map((stop) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [...stop.position] },
              properties: { color: focus.color, terminal: stop.terminal, index: stop.index },
            })),
          }
        : emptyCollection(),
    );
    applyStopsVisibility();
  };

  const applyStop = (): void => {
    const stop = state.stop;
    setSource(
      'selected-stop',
      stop
        ? {
            type: 'FeatureCollection',
            features: (stop.routes.length > 0 ? stop.routes : [-1]).map((route, order) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
              properties: {
                radius: 11 + 5 * order,
                color: network.routes[route]?.color ?? colors.foreground,
              },
            })),
          }
        : emptyCollection(),
    );
  };

  const applyPlan = (): void => {
    const plan = state.plan;
    setSource(
      'plan',
      plan
        ? {
            type: 'FeatureCollection',
            features: [
              ...plan.legs.map((leg) =>
                lineFeature(leg.points, { kind: leg.kind, color: leg.color }),
              ),
              ...pointCollection([plan.from, plan.to]).features,
            ],
          }
        : emptyCollection(),
    );
    applyStopsVisibility();
  };

  map.on('style.load', install);

  map.on('click', (event) => {
    const { x, y } = event.point;
    const layers = INTERACTIVE_LAYERS.filter((id) => map.getLayer(id));
    const features: MapGeoJSONFeature[] = map.queryRenderedFeatures(
      [
        [x - HIT_MARGIN, y - HIT_MARGIN],
        [x + HIT_MARGIN, y + HIT_MARGIN],
      ],
      { layers },
    );
    const bus = features.find((feature) => feature.layer.id === 'buses');
    const stop = features.find((feature) => feature.layer.id !== 'buses');
    const busKey: unknown = bus?.properties.key;
    const stopIndex: unknown = stop?.properties.index;
    if (typeof busKey === 'string') callbacks.onBus(busKey);
    else if (typeof stopIndex === 'number') callbacks.onStop(stopIndex);
  });
  map.on('mousemove', (event) => {
    const layers = INTERACTIVE_LAYERS.filter((id) => map.getLayer(id));
    const hit = map.queryRenderedFeatures(event.point, { layers }).length > 0;
    map.getCanvas().style.cursor = hit ? 'pointer' : '';
  });

  return {
    setTheme: (next) => {
      map.setStyle(STYLES[next], { diff: false });
    },
    setSelectedLine: (route) => {
      state.selected = route;
      applySelection();
    },
    setBuses: (buses, followed, dimmed) => {
      state.dimmed = dimmed;
      state.buses = {
        type: 'FeatureCollection',
        features: buses.map((bus) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [...bus.position] },
          properties: {
            key: bus.key,
            icon: `${network.routes[bus.route] ? `bus-${String(bus.route)}` : 'bus-unknown'}${
              bus.key === followed ? '-followed' : bus.live ? '' : '-scheduled'
            }`,
            followed: bus.key === followed,
            order: bus.key === followed ? 1 : 0,
            dim: dimmed,
          },
        })),
      };
      setSource('buses', state.buses);
    },
    setFocus: (focus) => {
      state.focus = focus;
      applyFocus();
    },
    setSelectedStop: (stop) => {
      state.stop = stop;
      applyStop();
    },
    setUser: (position) => {
      state.user = position;
      setSource('user', position ? pointCollection([position]) : emptyCollection());
    },
    setPlan: (plan) => {
      state.plan = plan;
      applyPlan();
    },
    fit: (points, maxZoom) => {
      const first = points[0];
      if (!first) return;
      const bounds = new maplibre.LngLatBounds([...first], [...first]);
      for (const point of points) bounds.extend([...point]);
      const run = (): void => {
        map.fitBounds(bounds, { maxZoom, padding: 40, duration: duration() });
      };
      // Before the first load, the initial bounds would override this framing.
      if (firstLoadDone) run();
      else map.once('load', run);
    },
    showStop: (stop) => {
      map.easeTo({
        center: [stop.lon, stop.lat],
        zoom: Math.max(map.getZoom(), 16),
        duration: duration(),
      });
    },
    showUser: (position) => {
      map.easeTo({
        center: [...position],
        zoom: Math.max(map.getZoom(), 16),
        duration: duration(),
      });
    },
    zoom: (direction) => {
      map.zoomTo(map.getZoom() + direction, { duration: duration() });
    },
    setPadding: (padding) => {
      map.setPadding(padding);
    },
    resize: () => {
      map.resize();
    },
    destroy: () => {
      map.remove();
    },
  };
}

/** Smallest capsule width (px); longer codes widen it. */
const CAPSULE_MIN_WIDTH = 34;
const CAPSULE_HEIGHT = 22;
const CAPSULE_SIDE_PADDING = 7;
const CAPSULE_RADIUS = 7;
/** Room around the capsule for its outline and, when followed, the outer ring. */
const CAPSULE_MARGIN = 5;

type MarkerColors = ReturnType<typeof readColors>;
type MarkerVariant = 'live' | 'scheduled' | 'followed';

/**
 * Bus marker: a capsule with the line code, sibling of the line badge. Live buses are filled with
 * the line color and outlined in the surface color so they read on any basemap; buses placed from
 * the schedule are hollow with a dashed border in the line color; the followed one gets an outer
 * ring in the foreground color. No arrow: the feed has no bearing.
 */
function busIcon({
  code,
  color,
  text,
  colors,
  variant,
}: {
  code: string;
  color: string;
  text: string;
  colors: MarkerColors;
  variant: MarkerVariant;
}): ImageData {
  const ratio = ICON_PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return new ImageData(1, 1);
  context.font = ICON_FONT;
  const textWidth = Math.ceil(context.measureText(code).width);
  const width = Math.max(CAPSULE_MIN_WIDTH, textWidth + 2 * CAPSULE_SIDE_PADDING);
  canvas.width = (width + 2 * CAPSULE_MARGIN) * ratio;
  canvas.height = (CAPSULE_HEIGHT + 2 * CAPSULE_MARGIN) * ratio;
  context.scale(ratio, ratio);
  context.translate(CAPSULE_MARGIN, CAPSULE_MARGIN);

  if (variant === 'followed') {
    context.beginPath();
    context.roundRect(-3.5, -3.5, width + 7, CAPSULE_HEIGHT + 7, CAPSULE_RADIUS + 3);
    context.lineWidth = 2.5;
    context.strokeStyle = colors.foreground;
    context.stroke();
  }
  context.beginPath();
  context.roundRect(0, 0, width, CAPSULE_HEIGHT, CAPSULE_RADIUS);
  if (variant === 'scheduled') {
    context.fillStyle = colors.surface;
    context.fill();
    context.setLineDash([4, 3]);
    context.lineWidth = 3;
    context.strokeStyle = color;
    context.stroke();
    context.setLineDash([]);
  } else {
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 2.5;
    context.strokeStyle = colors.surface;
    context.stroke();
  }
  context.font = ICON_FONT;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = variant === 'scheduled' ? colors.foreground : text;
  context.fillText(code, width / 2, CAPSULE_HEIGHT / 2 + 1);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Thin routes for the whole network, thicker when only the selected line is drawn. */
function routeWidth(selected: boolean): ExpressionSpecification {
  return selected
    ? ['interpolate', ['linear'], ['zoom'], 11, 4, 14, 6]
    : ['interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3];
}

/** Map animations; none for riders who ask for reduced motion. */
function duration(): number {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600;
}

function busSize(): ExpressionSpecification {
  const size = (base: number): ExpressionSpecification => [
    'case',
    ['get', 'followed'],
    base * 1.25,
    base,
  ];
  return ['interpolate', ['linear'], ['zoom'], 11, size(0.6), 13, size(0.8), 15, size(1)];
}

/** Theme tokens resolved for MapLibre: the variables hold light-dark() pairs it cannot parse. */
function readColors(
  element: HTMLElement,
): Record<'surface' | 'outline' | 'foreground' | 'neutral' | 'live', string> {
  const resolve = (variable: string): string => {
    element.style.color = `var(${variable})`;
    const color = getComputedStyle(element).color;
    element.style.color = '';
    return color;
  };
  return {
    surface: resolve('--card'),
    outline: resolve('--input'),
    foreground: resolve('--foreground'),
    neutral: resolve('--muted-foreground'),
    live: resolve('--live'),
  };
}

function emptyCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function pointCollection(points: readonly LonLat[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: points.map((point) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [...point] },
      properties: {},
    })),
  };
}

function lineFeature(points: readonly LonLat[], properties: Properties): Feature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: points.map((point) => [...point]) },
    properties,
  };
}

function stopFeature(stop: NetworkStop, properties: Properties): Feature {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] },
    properties: { index: stop.index, ...properties },
  };
}

function stopsData(stops: readonly NetworkStop[]): FeatureCollection {
  return { type: 'FeatureCollection', features: stops.map((stop) => stopFeature(stop, {})) };
}

function routesData(network: Network): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: network.routes.flatMap((route) =>
      route.shapes.flatMap((shapeId) => {
        const shape = network.shapes.get(shapeId);
        return shape ? [lineFeature(shape.points, { color: route.color, route: route.index })] : [];
      }),
    ),
  };
}
