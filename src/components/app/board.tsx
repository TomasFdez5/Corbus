// A stop's arrivals: its board (header and next buses) and the compact rows of stop lists.
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import type { Arrival } from '@/domain/arrivals';
import { formatDistance, walkingSeconds } from '@/domain/geo';
import { routeById, type Network, type NetworkStop } from '@/domain/network';
import { formatMinutes, formatTime } from '@/domain/timeFormat';
import type { Occupancy } from '@/domain/vehicles';
import type { DataStatus } from '@/domain/dataStatus';
import { cn } from '@/lib/utils';

import { refreshStopArrivals, useInView, useStopArrivals, type StopArrivals } from './hooks';
import { ItemRow, RowMeta, RowTitle } from './chrome';
import LineBadge from './LineBadge';
import { DataNotice, ErrorNotice } from './notices';

/** Below this, a bus is "Llegando" instead of "0 min". */
const ARRIVING_SECONDS = 45;

export const OCCUPANCY_LABELS: Record<Occupancy, string> = {
  'many-seats': 'Asientos libres',
  'few-seats': 'Pocos asientos libres',
  standing: 'Solo de pie',
};

/** "hacia Sector Sur y Fátima": tells apart stops that share a name. */
export function towardsLabel(stop: Pick<NetworkStop, 'towards'>): string {
  if (stop.towards.length === 0) return '';
  return `hacia ${stop.towards.join(' y ')}`;
}

/**
 * Minutes left, big; "Llegando" for a bus about to arrive; the clock time past an hour.
 * @param {boolean} live - Shows the pulsing dot of a bus seen on its way; rows that already carry
 * a live tag leave it off so the dot is not drawn twice.
 */
export function Eta({
  seconds,
  arrival,
  size = 'md',
  live = false,
}: {
  seconds: number;
  arrival: number;
  size?: 'sm' | 'md' | 'xl';
  live?: boolean;
}) {
  if (seconds < ARRIVING_SECONDS) {
    return (
      // The pulse is on the dot, so the word stays fully legible in the sun.
      <span
        className={cn(
          'inline-flex items-center gap-2 font-heading leading-none font-extrabold whitespace-nowrap',
          { sm: 'text-xl', md: 'text-2xl', xl: 'text-eta' }[size],
        )}
      >
        {live && (
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full bg-live motion-safe:animate-pulse"
          />
        )}
        Llegando
      </span>
    );
  }
  const big = { sm: 'text-xl', md: 'text-eta', xl: 'text-eta-xl' }[size];
  if (seconds >= 3600) {
    return (
      <span className={cn('font-heading leading-none font-extrabold tabular-nums', big)}>
        {formatTime(arrival)}
      </span>
    );
  }
  return (
    <span
      className={cn('font-heading leading-none font-extrabold whitespace-nowrap tabular-nums', big)}
    >
      {Math.round(seconds / 60)}
      <span className="ml-0.5 text-base font-semibold text-muted-foreground">min</span>
    </span>
  );
}

type SourceTagProps = {
  source: Arrival['source'];
  /** The bus is about to arrive: its dot pulses. */
  arriving: boolean;
  /** The data is not being refreshed (no connection, failed request): "live" would be untrue. */
  stale: boolean;
};

function SourceTag({ source, arriving, stale }: SourceTagProps) {
  if (source === 'live' && stale) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden="true" className="size-2 rounded-full border-2 border-current" />
        Última lectura
      </span>
    );
  }
  if (source === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className={cn('size-2 rounded-full bg-live', arriving && 'motion-safe:animate-pulse')}
        />
        En directo
      </span>
    );
  }
  if (source === 'unconfirmed') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden="true" className="size-2 rounded-full border-2 border-current" />
        Sin confirmar
      </span>
    );
  }
  return <span className="whitespace-nowrap">Programado</span>;
}

type ArrivalRowProps = {
  arrival: Arrival;
  network: Network;
  now: number;
  hero: boolean;
  /** Seconds the rider needs to walk to the stop, when known. */
  walkSeconds: number | null;
  stale: boolean;
};

/** Every row looks and behaves the same: nothing on it is tappable. */
function ArrivalRow({ arrival, network, now, hero, walkSeconds, stale }: ArrivalRowProps) {
  const route = routeById(network.routes, arrival.routeId);
  const seconds = arrival.arrivalTime - now;
  const late = walkSeconds !== null && seconds < walkSeconds;
  const content = (
    <>
      <LineBadge route={route} fallback={arrival.routeId} />
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug font-semibold text-pretty">
          {arrival.headsign}
        </span>
        {/* No bullets between the facts: a wrapped one would leave its dot alone on a line. */}
        <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm font-semibold text-muted-foreground">
          <SourceTag source={arrival.source} arriving={seconds < ARRIVING_SECONDS} stale={stale} />
          {arrival.occupancy && <span>{OCCUPANCY_LABELS[arrival.occupancy]}</span>}
          {late && <span className="text-foreground">Quizá no dé tiempo</span>}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <Eta seconds={seconds} arrival={arrival.arrivalTime} size={hero ? 'xl' : 'md'} />
        {hero && seconds < 3600 && (
          <span className="mt-1 text-sm font-semibold text-muted-foreground tabular-nums">
            {formatTime(arrival.arrivalTime)}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li className="flex items-center border-t border-border">
      <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pr-4 pl-4 text-left">
        {content}
      </div>
    </li>
  );
}

type StopBoardProps = {
  stopId: string;
  /** Null while the network is loading: the header shows a placeholder. */
  stop: NetworkStop | undefined;
  network: Network | null;
  now: number;
  arrivals: StopArrivals;
  status: DataStatus | null;
  /** How many arrivals to show; all of them when undefined. */
  limit?: number;
  /** The header opens the stop screen. */
  onOpen?: (() => void) | undefined;
  titleAs?: 'h1' | 'h2';
  walkSeconds?: number | null;
  /** Under the "no bus in the next hour" message (e.g. the next scheduled passes). */
  empty?: ReactNode;
  /** Between the header and the arrivals (detours). */
  children?: ReactNode;
  footer?: ReactNode;
};

export function StopBoard({
  stopId,
  stop,
  network,
  now,
  arrivals,
  status,
  limit,
  onOpen,
  titleAs: Title = 'h2',
  walkSeconds = null,
  empty,
  children,
  footer,
}: StopBoardProps) {
  const { data, failed } = arrivals;
  const list = data?.arrivals.slice(0, limit) ?? [];
  const first = list[0];
  const firstRoute = first && network ? routeById(network.routes, first.routeId) : undefined;
  const nextBusSummary =
    first && firstRoute
      ? `Próximo autobús: línea ${firstRoute.shortName}, ${
          first.arrivalTime - now < ARRIVING_SECONDS
            ? 'llegando'
            : `en ${formatMinutes(first.arrivalTime - now)}`
        }.`
      : '';
  const stale = status?.kind === 'offline' || (failed && data !== null);
  const header = (
    <span className="min-w-0 flex-1">
      <Title
        className={cn(
          'font-extrabold text-balance',
          Title === 'h1' ? 'text-2xl leading-tight' : 'text-xl leading-tight',
        )}
      >
        {stop?.name ?? <Skeleton className="h-7 w-48" />}
      </Title>
      <span className="mt-1 block text-sm text-muted-foreground">
        {stop && towardsLabel(stop)}
        {stop && stop.towards.length > 0 && ' · '}
        <span className="tabular-nums">Parada {stopId}</span>
      </span>
    </span>
  );

  // The stop screen is the stop itself: its header sits on the page and only the arrivals are a
  // card. Elsewhere (the home) the whole board is one card that opens the stop.
  const page = Title === 'h1';
  const top = (
    <>
      {onOpen ? (
        <button
          type="button"
          className="flex w-full items-start gap-2 py-4 pr-2 pl-4 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
          onClick={onOpen}
        >
          {header}
          <ChevronRight aria-hidden="true" className="mt-1 size-6 shrink-0 text-muted-foreground" />
        </button>
      ) : (
        <div className={page ? 'pb-4' : 'px-4 pt-4 pb-3'}>{header}</div>
      )}
      {children !== undefined && (
        <div className={cn('flex flex-col gap-2 pb-3', !page && 'px-3')}>{children}</div>
      )}
    </>
  );

  return (
    <section aria-label={stop ? `Llegadas a ${stop.name}` : `Llegadas a la parada ${stopId}`}>
      {page && top}
      <div
        className={cn(
          'overflow-hidden rounded-xl border border-border bg-card',
          // Without a header above them inside the card, the first row needs no top rule.
          page && '[&_li:first-child]:border-t-0',
        )}
      >
        {!page && top}
        {stale && (
          <div className="px-3 py-2">
            <DataNotice
              status={
                status?.kind === 'offline'
                  ? status
                  : { kind: 'offline', since: arrivals.receivedAt }
              }
            />
          </div>
        )}
        {/* Only the next bus is announced: a live list would be read out whole every minute. */}
        <p className="sr-only" aria-live="polite">
          {nextBusSummary}
        </p>
        <div>
          {data === null ? (
            failed ? (
              <div className="border-t border-border p-3">
                <ErrorNotice
                  title="No se pueden ver las llegadas"
                  text="Puede ser la conexión."
                  onRetry={() => {
                    refreshStopArrivals(stopId);
                  }}
                />
              </div>
            ) : (
              <ul aria-label="Cargando llegadas">
                {Array.from({ length: limit ?? 4 }, (_, index) => (
                  <li
                    key={index}
                    className="flex min-h-16 items-center gap-3 border-t border-border px-4"
                  >
                    <Skeleton className="h-8 w-11" />
                    <Skeleton className="h-5 flex-1" />
                    <Skeleton className="h-8 w-14" />
                  </li>
                ))}
              </ul>
            )
          ) : list.length === 0 ? (
            <>
              <p className="border-t border-border px-4 py-4 text-base">
                Ningún autobús en directo ahora.
                {empty === undefined && (
                  <span className="mt-1 block text-sm text-muted-foreground">
                    Al abrir la parada, líneas y horarios.
                  </span>
                )}
              </p>
              {empty}
            </>
          ) : network ? (
            <ul aria-label="Próximos autobuses">
              {list.map((arrival, index) => (
                <ArrivalRow
                  key={`${arrival.tripId}@${String(arrival.arrivalTime)}`}
                  arrival={arrival}
                  network={network}
                  now={now}
                  hero={index === 0}
                  walkSeconds={walkSeconds}
                  stale={stale}
                />
              ))}
            </ul>
          ) : null}
        </div>
        {footer}
      </div>
    </section>
  );
}

/** Board footnote, e.g. what "Sin confirmar" means. */
export function BoardNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

type StopItemProps = {
  stop: NetworkStop;
  /** Gives the lines of the stop as badges and the next bus of the stop its line. */
  network: Network | null;
  now?: number;
  /** The stop's next bus, or the lack of it, at the right of the row. */
  arrivals?: StopArrivals | undefined;
  /** The walk to the stop, when the rider's position is known. */
  walk?: { seconds: number; meters: number } | undefined;
  /** Lists the stop's lines under its name (search results). */
  badges?: boolean;
  /** The chevron says the row opens the stop; off when the row only picks it. */
  chevron?: boolean;
  disabled?: boolean;
  onOpen: () => void;
};

/** A stop in any list: name, "hacia … · Parada N", and what the list wants to add to it. */
export function StopItem({
  stop,
  network,
  now = 0,
  arrivals,
  walk,
  badges = false,
  chevron = true,
  disabled,
  onOpen,
}: StopItemProps) {
  const next = arrivals?.data?.arrivals[0];
  const route = next && network ? routeById(network.routes, next.routeId) : undefined;
  const where = towardsLabel(stop);
  return (
    <ItemRow
      disabled={disabled}
      chevron={chevron && !arrivals}
      trailing={
        arrivals && (
          <span className="flex shrink-0 items-center gap-2">
            {next ? (
              <>
                <LineBadge route={route} fallback={next.routeId} size="sm" />
                <Eta
                  seconds={next.arrivalTime - now}
                  arrival={next.arrivalTime}
                  size="sm"
                  live={next.source === 'live' && !arrivals.failed}
                />
              </>
            ) : arrivals.data ? (
              <span className="text-right text-sm whitespace-nowrap text-muted-foreground">
                Sin autobuses
              </span>
            ) : arrivals.failed ? (
              <span className="text-right text-sm whitespace-nowrap text-muted-foreground">
                Sin datos ahora
              </span>
            ) : (
              <Skeleton className="h-7 w-20" />
            )}
          </span>
        )
      }
      onClick={onOpen}
    >
      <RowTitle>{stop.name}</RowTitle>
      <RowMeta>
        {/* The walk goes first: it is what a rider nearby decides on, and the rest may be cut. */}
        {walk && (
          <>
            <b className="font-bold text-foreground">Unos {formatMinutes(walk.seconds)} andando</b>
            <span className="sr-only"> ({formatDistance(walk.meters)})</span>
            {' · '}
          </>
        )}
        {where}
        {where !== '' && ' · '}
        <span className="tabular-nums">Parada {stop.id}</span>
      </RowMeta>
      {badges && network && (
        <span className="mt-1.5 flex flex-wrap gap-1">
          {stop.routes.slice(0, 8).map((index) => (
            <LineBadge key={index} route={network.routes[index]} size="sm" />
          ))}
        </span>
      )}
    </ItemRow>
  );
}

type LiveStopRowProps = {
  stop: NetworkStop;
  network: Network;
  now: number;
  /** Only a few rows ask for their arrivals, to keep requests low. */
  live: boolean;
  /** Distance to the rider, when the row is about a nearby stop. */
  walkMeters?: number | undefined;
  onOpen: () => void;
};

/** A StopItem that polls its next bus while on screen. */
export function LiveStopRow({ stop, network, now, live, walkMeters, onOpen }: LiveStopRowProps) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const arrivals = useStopArrivals(live ? stop.id : null, inView);
  return (
    <div ref={ref}>
      <StopItem
        stop={stop}
        network={network}
        now={now}
        arrivals={live ? arrivals : undefined}
        walk={
          walkMeters === undefined
            ? undefined
            : { seconds: walkingSeconds(walkMeters), meters: walkMeters }
        }
        onOpen={onOpen}
      />
    </div>
  );
}
