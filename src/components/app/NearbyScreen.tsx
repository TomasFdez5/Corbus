import { MapPin, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { NearbyStop } from '@/domain/geo';
import type { Network, NetworkStop } from '@/domain/network';
import { GEOLOCATION_MESSAGES, type GeolocationError } from '@/lib/geolocation';

import { LiveStopRow } from './board';
import { EmptyState, RowList, ScreenTitle } from './chrome';
import { Notice } from './notices';

export type Nearby =
  { status: 'locating' | GeolocationError } | { status: 'done'; stops: NearbyStop<NetworkStop>[] };

/** Only the nearest stops ask for their next bus, to keep requests low. */
const LIVE_STOPS = 2;

type Props = {
  nearby: Nearby | null;
  network: Network | null;
  now: number;
  onStop: (stopIndex: number) => void;
  onSearch: () => void;
  onRetry: () => void;
};

/** "Paradas cercanas": stops within 1 km, nearest first, with the walk and the next bus. */
export default function NearbyScreen({ nearby, network, now, onStop, onSearch, onRetry }: Props) {
  return (
    <>
      <ScreenTitle>Paradas cercanas</ScreenTitle>
      <div className="mt-4" aria-live="polite">
        {nearby === null || nearby.status === 'locating' || !network ? (
          <EmptyState>Buscando la ubicación…</EmptyState>
        ) : nearby.status === 'done' ? (
          nearby.stops.length === 0 ? (
            <EmptyState>No hay paradas a menos de 1 km.</EmptyState>
          ) : (
            <>
              <RowList>
                {nearby.stops.map(({ stop, distanceMeters }, index) => (
                  <li key={stop.id}>
                    <LiveStopRow
                      stop={stop}
                      network={network}
                      now={now}
                      walkMeters={distanceMeters}
                      live={index < LIVE_STOPS}
                      onOpen={() => {
                        onStop(stop.index);
                      }}
                    />
                  </li>
                ))}
              </RowList>
            </>
          )
        ) : (
          <LocationProblem error={nearby.status} onSearch={onSearch} onRetry={onRetry} />
        )}
      </div>
    </>
  );
}

type LocationProblemProps = { error: GeolocationError; onSearch: () => void; onRetry?: () => void };

/** Location denied or unavailable: the search always works instead. */
export function LocationProblem({ error, onSearch, onRetry }: LocationProblemProps) {
  return (
    <Notice
      icon={<MapPin className="size-5" />}
      title={
        error === 'denied' ? 'Sin acceso a la ubicación' : 'No se ha podido obtener la ubicación'
      }
    >
      {error === 'denied' ? (
        <>
          <p className="mt-0.5">
            La parada se puede buscar por su nombre o por el número del poste.
          </p>
          <p className="mt-0.5">La ubicación se activa en los ajustes del navegador.</p>
        </>
      ) : (
        <p className="mt-0.5">{GEOLOCATION_MESSAGES[error]}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button onClick={onSearch}>
          <Search aria-hidden="true" className="size-4" />
          Buscar la parada
        </Button>
        {error !== 'denied' && error !== 'unsupported' && onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        )}
      </div>
    </Notice>
  );
}
