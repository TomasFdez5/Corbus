import { LocateFixed, Route as RouteIcon, Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { isLineCode, searchLines } from '@/domain/lineSearch';
import { stopsByIds, type Network, type NetworkRoute, type NetworkStop } from '@/domain/network';
import { isSearchableQuery, searchStops } from '@/domain/stopSearch';

import { StopItem } from './board';
import { ItemRow, ListSection, RowMeta, RowTitle } from './chrome';
import LineBadge from './LineBadge';
import SearchField, { FIELD_INPUT } from './SearchField';

const STOP_RESULTS = 6;
const LINE_RESULTS = 6;

type Props = {
  network: Network | null;
  query: string;
  onQuery: (query: string) => void;
  recentStopIds: readonly string[];
  onStop: (stopIndex: number) => void;
  onLine: (route: NetworkRoute) => void;
  onPlanTo: (stop: NetworkStop) => void;
  onNearby: () => void;
};

/** One field for stops (name or number), lines and neighbourhoods; results grouped by kind. */
export default function SearchScreen({
  network,
  query,
  onQuery,
  recentStopIds,
  onStop,
  onLine,
  onPlanTo,
  onNearby,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  // The rider came here to type.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const stops =
    network && isSearchableQuery(query) ? searchStops(network.stops, query, STOP_RESULTS) : [];
  const lines =
    network && query.trim() !== '' ? searchLines(network.routes, query).slice(0, LINE_RESULTS) : [];
  const recent = stopsByIds(network?.stops ?? [], recentStopIds);
  // A line code ("3", "c2") is looking for that line, not for stops 30–39 or a destination.
  const linesFirst = network !== null && isLineCode(network.routes, query);
  const destination =
    linesFirst || /^\s*\d+\s*$/.test(query) || stops.length !== 1 ? undefined : stops[0];

  const stopSection = stops.length > 0 && (
    <ListSection title="Paradas">
      {stops.map((stop) => (
        <li key={stop.id}>
          <StopItem
            stop={stop}
            network={network}
            badges
            onOpen={() => {
              onStop(stop.index);
            }}
          />
        </li>
      ))}
    </ListSection>
  );
  const lineSection = lines.length > 0 && (
    <ListSection title="Líneas">
      {lines.map((route) => (
        <li key={route.slug}>
          <ItemRow
            leading={<LineBadge route={route} />}
            onClick={() => {
              onLine(route);
            }}
          >
            <RowTitle>{route.longName}</RowTitle>
          </ItemRow>
        </li>
      ))}
    </ListSection>
  );

  return (
    <>
      <h1 className="sr-only">Buscar</h1>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <SearchField
          label="Buscar parada, número o línea"
          icon={<Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
          trailing={
            query !== '' && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Borrar la búsqueda"
                onClick={() => {
                  onQuery('');
                  inputRef.current?.focus();
                }}
              >
                <X aria-hidden="true" className="size-5" />
              </Button>
            )
          }
        >
          <input
            ref={inputRef}
            type="search"
            value={query}
            placeholder="Parada, número o línea"
            autoComplete="off"
            enterKeyHint="search"
            className={FIELD_INPUT}
            onChange={(event) => {
              onQuery(event.target.value);
            }}
          />
        </SearchField>
      </form>

      <div aria-live="polite" className="flex flex-col gap-4">
        {query.trim() === '' ? (
          <>
            {recent.length > 0 && (
              <ListSection title="Últimas consultadas">
                {recent.map((stop) => (
                  <li key={stop.id}>
                    <StopItem
                      stop={stop}
                      network={network}
                      badges
                      onOpen={() => {
                        onStop(stop.index);
                      }}
                    />
                  </li>
                ))}
              </ListSection>
            )}
            <Button variant="secondary" className="justify-start" onClick={onNearby}>
              <LocateFixed aria-hidden="true" className="size-5" />
              Paradas cercanas
            </Button>
            <p className="text-base text-muted-foreground">
              El número de la parada está en su poste.
            </p>
          </>
        ) : !network ? (
          <p className="text-base text-muted-foreground">Cargando paradas y líneas…</p>
        ) : stops.length + lines.length === 0 ? (
          <div role="status">
            <p className="text-base font-semibold">Sin resultados para «{query.trim()}»</p>
            <p className="mt-1 text-base text-muted-foreground">
              Se puede buscar por el nombre de la calle, un barrio o el número del poste de la
              parada (por ejemplo, 456).
            </p>
          </div>
        ) : (
          <>
            {linesFirst ? lineSection : stopSection}
            {linesFirst ? stopSection : lineSection}
            {destination && (
              <ListSection title="Cómo ir">
                <li>
                  <ItemRow
                    leading={<RouteIcon aria-hidden="true" className="size-5 shrink-0" />}
                    onClick={() => {
                      onPlanTo(destination);
                    }}
                  >
                    <RowTitle>Hasta {destination.name}</RowTitle>
                    <RowMeta>Desde la ubicación actual</RowMeta>
                  </ItemRow>
                </li>
              </ListSection>
            )}
          </>
        )}
      </div>
    </>
  );
}
