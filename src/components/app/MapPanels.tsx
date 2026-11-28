// What the map view shows beside the map: a bottom sheet on phones, the left panel on desktop.
import { Search, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { LineAlert } from '@/domain/alerts';
import { busNextStop, type BusView } from '@/domain/fleet';
import { searchLines } from '@/domain/lineSearch';
import type { Network, NetworkStop } from '@/domain/network';
import type { PlanOption } from '@/domain/planner';
import { formatDelay, formatTime } from '@/domain/timeFormat';
import { cn } from '@/lib/utils';

import { Eta, OCCUPANCY_LABELS } from './board';
import { EmptyState, ItemRow, ListSection, RowMeta, RowTitle, ScreenTitle } from './chrome';
import LineBadge from './LineBadge';
import { Callout, DetourAlert } from './notices';
import SearchField, { FIELD_INPUT } from './SearchField';
import { leaveText, LegStrip } from './PlannerScreen';

const UPCOMING_STOPS = 4;

type LinesProps = {
  network: Network;
  query: string;
  onQuery: (query: string) => void;
  /** Slug of the line on the map, if any. */
  selected: string | null;
  onLine: (slug: string) => void;
  /** Route indexes with trips today; null while the schedule loads. */
  servedToday: ReadonlySet<number> | null;
  alerts: readonly LineAlert[];
};

/** Every line; tapping one opens it. */
export function LinesPanel({
  network,
  query,
  onQuery,
  selected,
  onLine,
  servedToday,
  alerts,
}: LinesProps) {
  const lines = searchLines(network.routes, query);
  return (
    <>
      <ScreenTitle>Líneas</ScreenTitle>
      <SearchField
        label="Filtrar líneas por número o barrio"
        icon={<Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
      >
        <input
          type="search"
          value={query}
          placeholder="Número o barrio"
          autoComplete="off"
          className={FIELD_INPUT}
          onChange={(event) => {
            onQuery(event.target.value);
          }}
        />
      </SearchField>
      {lines.length === 0 ? (
        <EmptyState>No hay ninguna línea con ese número o barrio.</EmptyState>
      ) : (
        <ListSection
          title={query.trim() === '' ? 'Todas las líneas' : 'Líneas encontradas'}
          heading="h2"
        >
          {lines.map((route) => {
            const idle = servedToday !== null && !servedToday.has(route.index);
            const detour = alerts.some((alert) => alert.routeIds.includes(route.id));
            return (
              <li key={route.slug}>
                <ItemRow
                  aria-current={route.slug === selected ? 'true' : undefined}
                  leading={<LineBadge route={route} />}
                  onClick={() => {
                    onLine(route.slug);
                  }}
                >
                  <RowTitle>{route.longName}</RowTitle>
                  {(idle || detour) && (
                    <RowMeta>
                      {idle && 'Sin servicio hoy'}
                      {idle && detour && ' · '}
                      {detour && <b className="text-foreground">va desviada</b>}
                    </RowMeta>
                  )}
                </ItemRow>
              </li>
            );
          })}
        </ListSection>
      )}
    </>
  );
}

type BusProps = {
  bus: BusView;
  network: Network;
  alerts: readonly LineAlert[];
  now: number;
  /** The stop the rider came from: the panel leads with when the bus gets there. */
  fromStop: NetworkStop | null;
  onStop: (stopIndex: number) => void;
  onClose: () => void;
};

/** A followed bus: where it is going, when it reaches your stop, its next stops. */
export function BusPanel({ bus, network, alerts, now, fromStop, onStop, onClose }: BusProps) {
  const route = network.routes[bus.route];
  const { trip, vehicle } = bus;
  const next = busNextStop(bus, network);
  const delay = bus.delay ?? 0;
  const timeAt = (position: number): number =>
    (bus.dayStart ?? 0) + (trip?.times[position] ?? 0) + delay;
  const upcoming =
    trip && bus.dayStart !== null && next !== null
      ? trip.stops.slice(next, next + UPCOMING_STOPS).map((stopIndex, offset) => ({
          stop: network.stops[stopIndex],
          time: timeAt(next + offset),
          last: next + offset === trip.stops.length - 1,
        }))
      : [];
  const fromPosition =
    fromStop && trip && next !== null ? trip.stops.indexOf(fromStop.index, next) : -1;
  const routeAlerts = alerts.filter((alert) => route && alert.routeIds.includes(route.id));

  return (
    <>
      <div className="flex items-start gap-3">
        <LineBadge route={route} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl leading-tight font-extrabold text-balance">
            {trip && trip.headsign !== ''
              ? `hacia ${trip.headsign}`
              : (route?.longName ?? 'Autobús')}
          </h2>
          <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-base font-semibold">
            {bus.live ? (
              <span className="inline-flex items-center gap-1.5 text-live">
                <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                En directo
              </span>
            ) : (
              <span className="text-muted-foreground">Posición estimada según el horario</span>
            )}
            {bus.live && bus.delay !== null && <span>· {formatDelay(bus.delay)}</span>}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          // The phone's map has its own "Volver" over it; the desktop panel needs this one.
          className="hidden lg:inline-flex"
          aria-label="Cerrar"
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-5" />
        </Button>
      </div>

      {fromStop && fromPosition >= 0 && bus.dayStart !== null && (
        <Callout className="flex items-center gap-3 py-3" aria-live="polite">
          <span className="min-w-0 flex-1 text-base">
            Llega a <b>{fromStop.name}</b>
          </span>
          <Eta seconds={timeAt(fromPosition) - now} arrival={timeAt(fromPosition)} />
        </Callout>
      )}

      {routeAlerts.map((alert) => (
        <DetourAlert key={`${alert.title}|${alert.text}`} alert={alert} />
      ))}

      {upcoming.length > 0 ? (
        <ListSection title="Próximas paradas" heading="h3" ordered>
          {upcoming.map(({ stop, time, last }, offset) =>
            stop ? (
              <li key={`${stop.id}-${String(offset)}`}>
                <ItemRow
                  chevron={false}
                  trailing={<Eta seconds={time - now} arrival={time} size="sm" />}
                  onClick={() => {
                    onStop(stop.index);
                  }}
                >
                  <span
                    className={cn(
                      'block text-base leading-snug text-pretty',
                      offset === 0 || stop.index === fromStop?.index ? 'font-bold' : 'font-medium',
                    )}
                  >
                    {stop.name}
                    {stop.index === fromStop?.index && ' · Parada consultada'}
                  </span>
                  <RowMeta>
                    <span className="tabular-nums">
                      {last ? 'Última parada · ' : ''}
                      {formatTime(time)}
                    </span>
                  </RowMeta>
                </ItemRow>
              </li>
            ) : null,
          )}
        </ListSection>
      ) : (
        trip && <p className="text-base text-muted-foreground">Llegando al final del recorrido.</p>
      )}

      {vehicle && (
        <Collapsible>
          <CollapsibleTrigger className="flex min-h-11 w-full items-center text-left font-bold focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none">
            Más datos del autobús
          </CollapsibleTrigger>
          <CollapsibleContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base tabular-nums">
              <dt className="text-muted-foreground">Ocupación</dt>
              <dd>{vehicle.occupancy ? OCCUPANCY_LABELS[vehicle.occupancy] : 'Sin datos'}</dd>
              <dt className="text-muted-foreground">Velocidad</dt>
              <dd>
                {vehicle.speed === null
                  ? 'Sin datos'
                  : vehicle.speed < 0.5
                    ? 'Parado'
                    : `${String(Math.round(vehicle.speed * 3.6))} km/h`}
              </dd>
              {vehicle.plate && (
                <>
                  <dt className="text-muted-foreground">Matrícula</dt>
                  <dd>{vehicle.plate}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Última posición</dt>
              <dd>hace {Math.max(0, Math.round(now - vehicle.timestamp))} s</dd>
            </dl>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}

type PlanMapProps = {
  destination: string;
  option: PlanOption;
  network: Network;
  now: number;
  onSteps: () => void;
};

export function PlanMapPanel({ destination, option, network, now, onSteps }: PlanMapProps) {
  return (
    <>
      <ScreenTitle as="h2">{destination}</ScreenTitle>
      <p className="text-base tabular-nums">
        <b>{leaveText(option.leave, now)}</b> · llegada a las {formatTime(option.arrive)}
      </p>
      <p className="flex flex-wrap items-center gap-1.5 text-base font-semibold text-muted-foreground">
        <LegStrip legs={option.legs} network={network} />
      </p>
      <Button variant="secondary" onClick={onSteps}>
        Ver los pasos
      </Button>
    </>
  );
}
