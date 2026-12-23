import { LocateFixed, Search, Star } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { riderAlerts, type LineAlert } from '@/domain/alerts';
import { stopsByIds, type Network, type NetworkStop } from '@/domain/network';
import type { DataStatus } from '@/domain/dataStatus';

import { LiveStopRow, StopBoard } from './board';
import { Attribution, EmptyState, RowList, SectionTitle } from './chrome';
import { useInView, useStopArrivals, type LocationPermission } from './hooks';
import { LocationProblem, type Nearby } from './NearbyScreen';
import { DataNotice, DetourAlert, LINK } from './notices';
import { InstallOption } from './pwa';
import { FIELD_BOX } from './SearchField';

/** Nearby stops previewed on the home. */
const NEARBY_PREVIEW = 3;
const RECENT_SHOWN = 3;
const DETOURS_SHOWN = 2;

type Props = {
  network: Network | null;
  now: number;
  status: DataStatus | null;
  favoriteStopIds: readonly string[];
  recentStopIds: readonly string[];
  alerts: readonly LineAlert[];
  nearby: Nearby | null;
  permission: LocationPermission;
  onStop: (stopIndex: number) => void;
  onNearby: () => void;
  onSearch: () => void;
  onLine: (slug: string) => void;
};

/**
 * The home, always the same: search, your stops, the stops around you and the last ones you
 * looked up. Every stop shows its next bus; a stop appears only once.
 */
export default function HomeScreen({
  network,
  now,
  status,
  favoriteStopIds,
  recentStopIds,
  alerts,
  nearby,
  permission,
  onStop,
  onNearby,
  onSearch,
  onLine,
}: Props) {
  const stops = network?.stops ?? [];
  const [first, ...rest] = stopsByIds(stops, favoriteStopIds);
  const shown = new Set(favoriteStopIds);
  const nearbyStops =
    nearby?.status === 'done'
      ? nearby.stops.filter(({ stop }) => !shown.has(stop.id)).slice(0, NEARBY_PREVIEW)
      : [];
  for (const { stop } of nearbyStops) shown.add(stop.id);
  const recent = stopsByIds(stops, recentStopIds)
    .filter((stop) => !shown.has(stop.id))
    .slice(0, RECENT_SHOWN);

  const routeIds = (stop: NetworkStop): string[] =>
    stop.routes.flatMap((index) => network?.routes[index]?.id ?? []);
  const detours = riderAlerts(
    alerts,
    stopsByIds(stops, favoriteStopIds).map((stop) => ({
      name: stop.name,
      routeIds: routeIds(stop),
    })),
  );
  const row = (stop: NetworkStop, walkMeters?: number): ReactNode =>
    network && (
      <li key={stop.id}>
        <LiveStopRow
          stop={stop}
          network={network}
          now={now}
          walkMeters={walkMeters}
          live
          onOpen={() => {
            onStop(stop.index);
          }}
        />
      </li>
    );

  return (
    <>
      <h1 className="sr-only">Paradas</h1>
      <SearchBar onSearch={onSearch} />
      {/* Only worth saying when stops with times are on the page. */}
      {status?.kind !== 'offline' && favoriteStopIds.length > 0 && <DataNotice status={status} />}
      {detours.slice(0, DETOURS_SHOWN).map((alert) => {
        const slug = network?.routes.find((route) => route.id === alert.routeIds[0])?.slug;
        return (
          <DetourAlert
            key={`${alert.title}|${alert.text}`}
            alert={alert}
            summary={`Afecta a la parada ${alert.stopName}.`}
            action={
              slug ? (
                <button
                  type="button"
                  className={LINK}
                  onClick={() => {
                    onLine(slug);
                  }}
                >
                  Ver el desvío
                </button>
              ) : null
            }
          />
        );
      })}
      {detours.length > DETOURS_SHOWN && (
        <p className="text-sm text-muted-foreground">
          {detours.length - DETOURS_SHOWN === 1
            ? 'Y otro desvío en las líneas de las paradas guardadas.'
            : `Y ${String(detours.length - DETOURS_SHOWN)} desvíos más en las líneas de las paradas guardadas.`}
        </p>
      )}

      <HomeSection id="tus-paradas" title="Paradas guardadas">
        {first ? (
          <>
            <HomeBoard
              stopId={first.id}
              stop={first}
              network={network}
              now={now}
              status={status}
              onOpen={() => {
                onStop(first.index);
              }}
            />
            {rest.length > 0 && <RowList className="mt-2">{rest.map((stop) => row(stop))}</RowList>}
          </>
        ) : favoriteStopIds[0] !== undefined ? (
          // The network is loading: the board shows its placeholder meanwhile.
          <HomeBoard
            stopId={favoriteStopIds[0]}
            stop={undefined}
            network={network}
            now={now}
            status={status}
            onOpen={undefined}
          />
        ) : (
          <EmptyState icon={<Star className="size-5" />}>
            Una parada guardada aparece aquí, con sus tiempos. Se guarda con{' '}
            <b className="text-foreground">Guardar</b> al abrirla.
          </EmptyState>
        )}
      </HomeSection>

      <HomeSection id="cerca" title="Paradas cercanas">
        {nearby?.status === 'done' ? (
          nearby.stops.length === 0 ? (
            <EmptyState>No hay paradas a menos de 1 km.</EmptyState>
          ) : (
            nearbyStops.length > 0 && (
              <RowList>
                {nearbyStops.map(({ stop, distanceMeters }) => row(stop, distanceMeters))}
              </RowList>
            )
          )
        ) : nearby?.status === 'locating' ? (
          <p className="text-base text-muted-foreground" aria-live="polite">
            Buscando paradas cercanas…
          </p>
        ) : permission === 'denied' || nearby?.status === 'denied' ? (
          <LocationProblem error="denied" onSearch={onSearch} />
        ) : (
          <>
            <Button
              variant={first ? 'secondary' : 'default'}
              size={first ? 'default' : 'lg'}
              className="w-full"
              onClick={onNearby}
            >
              <LocateFixed aria-hidden="true" className="size-5" />
              Usar la ubicación
            </Button>
            <p className="mt-2 text-sm text-muted-foreground">
              La ubicación no sale de este dispositivo.
            </p>
          </>
        )}
      </HomeSection>

      {recent.length > 0 && (
        <HomeSection id="recientes" title="Últimas consultadas">
          <RowList>{recent.map((stop) => row(stop))}</RowList>
        </HomeSection>
      )}

      <Attribution className="mt-2" />
      {/* Last: it shows up once the browser offers to install, and must not push anything. */}
      <InstallOption />
    </>
  );
}

function HomeSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <SectionTitle id={id}>{title}</SectionTitle>
      {children}
    </section>
  );
}

type HomeBoardProps = {
  stopId: string;
  stop: NetworkStop | undefined;
  network: Network | null;
  now: number;
  status: DataStatus | null;
  onOpen: (() => void) | undefined;
};

/** The first saved stop's board, polling while on screen. */
function HomeBoard({ stopId, ...props }: HomeBoardProps) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const arrivals = useStopArrivals(stopId, inView);
  return (
    <div ref={ref}>
      <StopBoard {...props} stopId={stopId} arrivals={arrivals} limit={3} />
    </div>
  );
}

/** Opens the search screen; looks like the field it leads to. */
function SearchBar({ onSearch }: { onSearch: () => void }) {
  return (
    <button
      type="button"
      className={cn(
        FIELD_BOX,
        'w-full text-left text-base text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none',
      )}
      onClick={onSearch}
    >
      <Search aria-hidden="true" className="size-5 shrink-0" />
      Parada, número o línea
    </button>
  );
}
