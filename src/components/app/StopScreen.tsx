import { Footprints, MapPin, Navigation, Share2, Star } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { LoadedDay } from '@/domain/fleet';
import {
  distanceMeters,
  formatDistance,
  MAX_WALKING_DISTANCE_METERS,
  walkingSeconds,
} from '@/domain/geo';
import type { Network, NetworkStop } from '@/domain/network';
import type { LonLat } from '@/domain/pathGeometry';
import { formatMinutes } from '@/domain/timeFormat';
import { nextDepartures } from '@/domain/timetable';
import type { DataStatus } from '@/domain/dataStatus';
import { GEOLOCATION_MESSAGES, getPosition, type GeolocationError } from '@/lib/geolocation';
import { cn } from '@/lib/utils';

import { BoardNote, StopBoard } from './board';
import { ItemRow, ListSection, RowTitle, ScreenHeader, Screen } from './chrome';
import { useStopArrivals, type LocationPermission } from './hooks';
import LineBadge from './LineBadge';
import NextDepartures from './NextDepartures';
import { DetourAlert } from './notices';

type Walk = { status: 'idle' | 'locating' | GeolocationError } | { status: 'done'; meters: number };

/** Next scheduled passes listed when the board has no bus in the next hour. */
const NEXT_DEPARTURES_SHOWN = 4;
/** The scheduled passes are recomputed at this pace, not every second. */
const DEPARTURES_REFRESH_SECONDS = 30;

type Props = {
  stop: NetworkStop;
  network: Network;
  now: number;
  /** Loaded service days (today and yesterday): the stop's schedule. */
  days: readonly LoadedDay[];
  /** Tomorrow's service day, for when today's service is over; null until known. */
  nextDay: LoadedDay | null;
  status: DataStatus | null;
  /** Whether the position may be read without asking (it is never sent anywhere). */
  permission: LocationPermission;
  onUser: (position: LonLat) => void;
  favorite: boolean;
  onFavorite: () => void;
  onPlanTo: () => void;
  onMap: () => void;
  onShare: () => void;
  /** Opens a line's sheet, in the direction and at the stop the rider is at. */
  onLine: (slug: string, stopIndex: number) => void;
  onBack: () => void;
  backLabel: string;
};

/**
 * A stop: every official arrival, big and first. Its own actions sit under the arrivals (save and
 * share in the header), so they are never mistaken for the app's tabs.
 */
export default function StopScreen(props: Props) {
  const { stop, network, now, days, nextDay, status, permission, favorite } = props;
  const arrivals = useStopArrivals(stop.id);
  const [walk, setWalk] = useState<Walk>({ status: 'idle' });
  // With the permission granted, every stop measures from where the rider is now, unasked: a
  // position kept from an earlier stop would be stale once they have walked.
  const autoLocate = permission === 'granted' && walk.status === 'idle';
  const meters = walk.status === 'done' ? walk.meters : null;
  const near = meters !== null && meters <= MAX_WALKING_DISTANCE_METERS;
  const walkSeconds = near ? walkingSeconds(meters) : null;

  const applyPosition = (position: GeolocationPosition | GeolocationError): void => {
    if (typeof position === 'string') {
      setWalk({ status: position });
      return;
    }
    const { latitude: lat, longitude: lon } = position.coords;
    props.onUser([lon, lat]);
    setWalk({ status: 'done', meters: distanceMeters({ lat, lon }, stop) });
  };
  const onAutoPosition = useEffectEvent(applyPosition);
  useEffect(() => {
    if (!autoLocate) return;
    let cancelled = false;
    void getPosition().then((position) => {
      if (!cancelled) onAutoPosition(position);
    });
    return () => {
      cancelled = true;
    };
  }, [autoLocate]);

  const locate = async (): Promise<void> => {
    setWalk({ status: 'locating' });
    applyPosition(await getPosition());
  };

  const data = arrivals.data;
  const unconfirmed = data?.arrivals.some((arrival) => arrival.source === 'unconfirmed') ?? false;
  const boardEmpty = data !== null && data.arrivals.length === 0;

  // Only needed when the board is empty; coarse in time so it is not redone every second.
  const departuresAt = Math.floor(now / DEPARTURES_REFRESH_SECONDS) * DEPARTURES_REFRESH_SECONDS;
  const departures = useMemo(
    () =>
      boardEmpty
        ? nextDepartures(
            nextDay ? [...days, nextDay] : days,
            stop.index,
            departuresAt,
            NEXT_DEPARTURES_SHOWN,
          )
        : [],
    [boardEmpty, days, nextDay, stop.index, departuresAt],
  );
  const loadingDays = days.length === 0;

  return (
    <Screen
      label={`Parada ${stop.id}`}
      header={
        <ScreenHeader
          backLabel={props.backLabel}
          onBack={props.onBack}
          actions={
            <>
              <Button variant="ghost" className="px-2.5" onClick={props.onFavorite}>
                <Star aria-hidden="true" className={cn('size-5', favorite && 'fill-current')} />
                {favorite ? 'Guardada' : 'Guardar'}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Compartir esta parada"
                onClick={props.onShare}
              >
                <Share2 aria-hidden="true" className="size-5" />
              </Button>
            </>
          }
        />
      }
    >
      <StopBoard
        stopId={stop.id}
        stop={stop}
        network={network}
        now={now}
        arrivals={arrivals}
        status={status}
        titleAs="h1"
        walkSeconds={walkSeconds}
        empty={
          boardEmpty ? (
            <NextDepartures
              departures={departures}
              network={network}
              now={now}
              loading={loadingDays}
            />
          ) : undefined
        }
        footer={
          unconfirmed && <BoardNote>Sin confirmar: el autobús aún no envía su posición.</BoardNote>
        }
      >
        {data && data.alerts.length > 0
          ? data.alerts.map((alert) => (
              <DetourAlert
                key={`${alert.title}|${alert.text}|${alert.url ?? ''}`}
                alert={alert}
                collapsible
              />
            ))
          : undefined}
      </StopBoard>

      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <WalkLine
            walk={autoLocate ? { status: 'locating' } : walk}
            meters={meters}
            walkSeconds={walkSeconds}
            onLocate={() => void locate()}
          />
        </div>
        <Button variant="secondary" onClick={props.onMap}>
          <MapPin aria-hidden="true" className="size-4 shrink-0" />
          Ver en el mapa
        </Button>
        <Button variant="secondary" onClick={props.onPlanTo}>
          <Navigation aria-hidden="true" className="size-4 shrink-0" />
          Cómo ir aquí
        </Button>
      </div>

      {stop.routes.length > 0 && (
        <ListSection title="Líneas en esta parada">
          {stop.routes.map((index) => {
            const route = network.routes[index];
            return (
              route && (
                <li key={route.slug}>
                  <ItemRow
                    leading={<LineBadge route={route} />}
                    onClick={() => {
                      props.onLine(route.slug, stop.index);
                    }}
                  >
                    <RowTitle>{route.longName}</RowTitle>
                  </ItemRow>
                </li>
              )
            );
          })}
        </ListSection>
      )}
    </Screen>
  );
}

type WalkLineProps = {
  walk: Walk;
  meters: number | null;
  walkSeconds: number | null;
  onLocate: () => void;
};

/** "¿Da tiempo a llegar?": automatic when the position is known, one tap otherwise. */
function WalkLine({ walk, meters, walkSeconds, onLocate }: WalkLineProps) {
  if (meters !== null) {
    return (
      <p className="flex items-center gap-2 text-base" aria-live="polite">
        <Footprints aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        {walkSeconds === null ? (
          `Quedan más de ${formatDistance(MAX_WALKING_DISTANCE_METERS)} hasta esta parada.`
        ) : (
          <span>
            A unos <b>{formatMinutes(walkSeconds)} andando</b> ({formatDistance(meters)}).
          </span>
        )}
      </p>
    );
  }
  return (
    <div aria-live="polite">
      <Button
        variant="secondary"
        disabled={walk.status === 'locating'}
        className="w-full"
        onClick={onLocate}
      >
        <Footprints aria-hidden="true" className="size-4" />
        {walk.status === 'locating' ? 'Buscando la ubicación…' : '¿Da tiempo a llegar?'}
      </Button>
      {walk.status !== 'idle' && walk.status !== 'locating' && walk.status !== 'done' && (
        <p className="mt-2 text-sm text-muted-foreground">{GEOLOCATION_MESSAGES[walk.status]}</p>
      )}
    </div>
  );
}
