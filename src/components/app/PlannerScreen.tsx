import { ArrowUpDown, Footprints, LocateFixed, Map as MapIcon, MapPin } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import type { LatLon } from '@/domain/geo';
import type { Network, NetworkStop } from '@/domain/network';
import type { BusLeg, PlanLeg, PlanOption } from '@/domain/planner';
import { searchStops } from '@/domain/stopSearch';
import { formatMinutes, formatTime } from '@/domain/timeFormat';
import { cn } from '@/lib/utils';

import { StopItem } from './board';
import { ItemRow, ListSection, RowList, Screen, ScreenHeader, ScreenTitle } from './chrome';
import LineBadge from './LineBadge';
import { Notice } from './notices';
import { InstallOption } from './pwa';
import SearchField, { FIELD_INPUT } from './SearchField';

const SUGGESTIONS = 6;
/** Label of the rider's own position as a trip end. */
export const MY_LOCATION = 'Ubicación actual';

export type PlanPoint = {
  label: string;
  position: LatLon;
  /** Set when the point is a stop. */ stopId?: string;
};
export type PlanEnd = 'from' | 'to';
export type Plan = {
  from: PlanPoint | null;
  to: PlanPoint | null;
  /** Key (see `optionKey`) of the option whose steps are shown: not its place in the list, which
   * changes as departures go by. */
  selected: string | null;
  step: 'options' | 'steps';
};

type FieldsProps = {
  network: Network;
  from: PlanPoint | null;
  to: PlanPoint | null;
  favoriteStops: readonly NetworkStop[];
  locating: boolean;
  /** Why the origin could not be taken from the rider's position; `token` changes on each failure. */
  originIssue: { message: string; token: number } | null;
  onPoint: (end: PlanEnd, point: PlanPoint | null) => void;
  onMyLocation: (end: PlanEnd) => void;
  /** Lets the rider tap the stop on the map instead of typing it. */
  onPickOnMap: (end: PlanEnd) => void;
  onSwap: () => void;
};

type PlannerProps = {
  fields: FieldsProps;
  step: Plan['step'];
  options: readonly PlanOption[] | null;
  /** The option whose steps are shown. */
  option: PlanOption | null;
  now: number;
  /** Header of the entry screen (the app's top bar). */
  header: ReactNode;
  onSelect: (key: string) => void;
  onOptions: () => void;
  /** Whether the bus of a trip is on the map now. */
  canFollow: (tripId: string) => boolean;
  onFollow: (leg: BusLeg) => void;
  onMap: () => void;
};

/** "Cómo ir": the entry, then the options, then the steps of the chosen one. */
export default function Planner({
  fields,
  step,
  options,
  option,
  now,
  header,
  onSelect,
  onOptions,
  canFollow,
  onFollow,
  onMap,
}: PlannerProps) {
  const { network, from, to } = fields;
  if (from && to && step === 'steps' && option) {
    return (
      <Screen label="Pasos" header={<ScreenHeader backLabel="Opciones" onBack={onOptions} />}>
        <PlanSteps
          network={network}
          option={option}
          destination={to.label}
          now={now}
          canFollow={canFollow}
          onFollow={onFollow}
          onMap={onMap}
        />
      </Screen>
    );
  }
  // The entry and the options are one screen: the fields keep their place in the tree, so editing
  // one (which clears its point) never rebuilds them, and the rider keeps typing where they are.
  const complete = from !== null && to !== null;
  return (
    <Screen label={complete ? 'Opciones' : 'Cómo ir'} header={header}>
      <ScreenTitle
        // Visible only while nothing is chosen yet, so the fields do not jump while typing.
        className={from === null && to === null ? undefined : 'sr-only'}
      >
        {complete ? `Opciones para ir a ${to.label}` : '¿A dónde?'}
      </ScreenTitle>
      <PlanFields {...fields} />
      {complete ? (
        <>
          {step === 'steps' && !option && options !== null && (
            <Notice title="Ese viaje ya ha salido">
              <p className="mt-0.5">Estas son las opciones actuales.</p>
            </Notice>
          )}
          <PlanOptions network={network} options={options} now={now} onSelect={onSelect} />
        </>
      ) : (
        <>
          <FavoriteStops {...fields} />
          <InstallOption />
        </>
      )}
    </Screen>
  );
}

/** Saved stops as shortcuts to the destination, while the trip is being entered. */
function FavoriteStops({ favoriteStops, onPoint }: FieldsProps) {
  if (favoriteStops.length === 0) return null;
  return (
    <ListSection title="Paradas guardadas">
      {favoriteStops.map((stop) => (
        <li key={stop.id}>
          <StopItem
            stop={stop}
            network={null}
            chevron={false}
            onOpen={() => {
              onPoint('to', { label: stop.name, position: stop, stopId: stop.id });
            }}
          />
        </li>
      ))}
    </ListSection>
  );
}

function PlanFields(props: FieldsProps) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-2">
      <div className="flex min-w-0 flex-col gap-2">
        <PointField
          {...props}
          end="from"
          point={props.from}
          label="Desde"
          placeholder="Ubicación o parada"
        />
        <PointField
          {...props}
          end="to"
          point={props.to}
          label="Hasta"
          placeholder="Parada o número"
        />
      </div>
      <Button
        variant="ghost"
        size="icon"
        // Centered between the two fields, which stay put when a suggestion list opens under one.
        className="mt-10"
        aria-label="Intercambiar «Desde» y «Hasta»"
        onClick={props.onSwap}
      >
        <ArrowUpDown aria-hidden="true" className="size-5" />
      </Button>
    </div>
  );
}

type PointFieldProps = FieldsProps & {
  end: PlanEnd;
  point: PlanPoint | null;
  label: string;
  placeholder: string;
};

function PointField({
  end,
  point,
  label,
  placeholder,
  network,
  favoriteStops,
  locating,
  originIssue,
  onPoint,
  onMyLocation,
  onPickOnMap,
}: PointFieldProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const issue = end === 'from' && !point ? originIssue : null;
  // A failed attempt to find the rider leaves the cursor in the field that needs an answer.
  const issueToken = issue?.token;
  useEffect(() => {
    if (issueToken !== undefined) inputRef.current?.focus();
  }, [issueToken]);
  const listId = `plan-${end}-sugerencias`;
  const stops =
    query.trim() === '' ? favoriteStops : searchStops(network.stops, query, SUGGESTIONS);
  const close = (): void => {
    setQuery('');
    setOpen(false);
  };

  return (
    <div>
      <SearchField
        label={label}
        prefix={label}
        icon={
          point?.label === MY_LOCATION && !open ? (
            <LocateFixed aria-hidden="true" className="size-4 shrink-0" />
          ) : undefined
        }
      >
        <input
          ref={inputRef}
          type="text"
          value={open ? query : (point?.label ?? query)}
          placeholder={placeholder}
          autoComplete="off"
          aria-controls={open ? listId : undefined}
          className={cn(FIELD_INPUT, 'font-semibold placeholder:font-normal')}
          onFocus={() => {
            setOpen(true);
          }}
          onBlur={() => {
            // Leave time for a tap on a suggestion to land first.
            window.setTimeout(close, 150);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            if (point) onPoint(end, null);
          }}
        />
      </SearchField>
      {end === 'from' && !point && locating && !open && (
        <p className="mt-1 px-1 text-base text-muted-foreground" role="status">
          Buscando la ubicación…
        </p>
      )}
      {issue && <p className="mt-1 px-1 text-base">{issue.message}</p>}
      {open && (
        <RowList id={listId} aria-label="Sugerencias" className="mt-1">
          <li>
            <ItemRow
              disabled={locating}
              chevron={false}
              leading={<LocateFixed aria-hidden="true" className="size-5 shrink-0" />}
              onClick={() => {
                onMyLocation(end);
                close();
              }}
            >
              {locating ? 'Buscando la ubicación…' : MY_LOCATION}
            </ItemRow>
          </li>
          <li>
            <ItemRow
              chevron={false}
              leading={<MapPin aria-hidden="true" className="size-5 shrink-0" />}
              onClick={() => {
                onPickOnMap(end);
                close();
              }}
            >
              Elegir en el mapa
            </ItemRow>
          </li>
          {stops.map((stop) => (
            <li key={stop.id}>
              <StopItem
                stop={stop}
                network={null}
                chevron={false}
                onOpen={() => {
                  onPoint(end, { label: stop.name, position: stop, stopId: stop.id });
                  close();
                }}
              />
            </li>
          ))}
        </RowList>
      )}
    </div>
  );
}

type OptionsProps = {
  network: Network;
  options: readonly PlanOption[] | null;
  now: number;
  onSelect: (key: string) => void;
};

/** The options found: when to leave is the headline. */
function PlanOptions({ network, options, now, onSelect }: OptionsProps) {
  return (
    <div aria-live="polite" className="flex flex-col gap-2.5">
      {options === null ? (
        <p className="text-base text-muted-foreground">Buscando autobuses…</p>
      ) : options.length === 0 ? (
        <Notice title="Sin autobuses en la próxima hora y media">
          <p className="mt-0.5">
            Se puede probar más tarde o elegir otra parada cerca del destino.
          </p>
        </Notice>
      ) : (
        <>
          <h2 className="sr-only">Opciones</h2>
          {options.map((option, index) => (
            <button
              key={optionKey(option)}
              type="button"
              className="block w-full rounded-xl border border-border bg-card px-4 py-3.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => {
                onSelect(optionKey(option));
              }}
            >
              {index === 0 && (
                <span className="block text-base font-bold text-muted-foreground">
                  Llegada más temprana
                </span>
              )}
              <span className="flex items-baseline gap-2">
                <span className="flex-1 font-heading text-xl leading-tight font-extrabold tabular-nums">
                  {leaveText(option.leave, now)}
                </span>
                <span className="font-bold tabular-nums">
                  {formatMinutes(option.arrive - option.leave)}
                </span>
              </span>
              <span className="mt-2.5 flex flex-wrap items-center gap-1.5 text-base font-semibold text-muted-foreground">
                <LegStrip legs={option.legs} network={network} />
              </span>
              <span className="mt-1.5 flex flex-wrap gap-x-2 text-base text-muted-foreground tabular-nums">
                <span>Llegada a las {formatTime(option.arrive)}</span>
                <span>· {option.transfers === 0 ? 'sin transbordos' : '1 transbordo'}</span>
              </span>
            </button>
          ))}
          <p className="text-base text-muted-foreground">
            Horas según el horario, no en directo. Solo líneas de Aucorsa, con un transbordo como
            máximo.
          </p>
        </>
      )}
    </div>
  );
}

export function LegStrip({ legs, network }: { legs: readonly PlanLeg[]; network: Network }) {
  return legs.map((leg, index) => (
    <span key={legKey(leg)} className="inline-flex items-center gap-1.5">
      {index > 0 && <span aria-hidden="true">›</span>}
      {leg.kind === 'walk' ? (
        <span className="inline-flex items-center gap-0.5 tabular-nums">
          <Footprints aria-hidden="true" className="size-4" />
          <span className="sr-only">Andando </span>
          {formatMinutes(leg.seconds)}
        </span>
      ) : (
        <LineBadge route={network.routes[leg.trip.route]} size="sm" />
      )}
    </span>
  ));
}

type StepsProps = {
  network: Network;
  option: PlanOption;
  destination: string;
  now: number;
  canFollow: (tripId: string) => boolean;
  onFollow: (leg: BusLeg) => void;
  onMap: () => void;
};

/** Step by step, as a timeline: walk, take the bus, get off, walk. */
function PlanSteps({ network, option, destination, now, canFollow, onFollow, onMap }: StepsProps) {
  const stopName = (index: number | undefined): string =>
    index === undefined ? '' : (network.stops[index]?.name ?? '');
  return (
    <>
      <div>
        <ScreenTitle>{destination}</ScreenTitle>
        <p className="mt-1 text-base tabular-nums">
          <b>{leaveText(option.leave, now)}</b> · llegada a las {formatTime(option.arrive)} (
          {formatMinutes(option.arrive - option.leave)})
        </p>
      </div>
      <ol className="flex flex-col">
        {option.legs.map((leg, index) => {
          const last = index === option.legs.length - 1;
          if (leg.kind === 'walk') {
            const next = option.legs[index + 1];
            const target =
              next?.kind === 'bus' ? stopName(next.trip.stops[next.board]) : 'el destino';
            return (
              <Step
                key={legKey(leg)}
                node={<Footprints aria-hidden="true" className="size-5" />}
                line="walk"
                last={last}
              >
                <p className="text-base leading-snug font-semibold">
                  Andar {formatMinutes(leg.seconds)} hasta {target}
                </p>
              </Step>
            );
          }
          const route = network.routes[leg.trip.route];
          const boardTime = leg.trip.times[leg.board] ?? 0;
          const alightTime = leg.trip.times[leg.alight] ?? 0;
          const stops = leg.alight - leg.board;
          return [
            <Step
              key={legKey(leg)}
              node={<LineBadge route={route} />}
              line="bus"
              color={route?.color}
              last={false}
            >
              <p className="text-base leading-snug font-semibold">
                Coger el {route?.shortName} hacia {leg.trip.headsign}
              </p>
              <p className="text-base text-muted-foreground tabular-nums">
                En {stopName(leg.trip.stops[leg.board])} · pasa a las {formatTime(boardTime)}{' '}
                (horario)
                {boardTime > now && `, en ${formatMinutes(boardTime - now)}`}
              </p>
              {canFollow(leg.trip.id) && (
                <Button
                  variant="secondary"
                  className="mt-2"
                  onClick={() => {
                    onFollow(leg);
                  }}
                >
                  <MapIcon aria-hidden="true" className="size-4" />
                  Ver por dónde va
                </Button>
              )}
            </Step>,
            <Step
              key={`${legKey(leg)}:off`}
              node={<span className="size-3.5 rounded-full border-3 border-foreground bg-card" />}
              line={last ? null : 'walk'}
              last={last}
            >
              <p className="text-base leading-snug font-semibold">
                Bajar en {stopName(leg.trip.stops[leg.alight])}
              </p>
              <p className="text-base text-muted-foreground tabular-nums">
                {stops} {stops === 1 ? 'parada' : 'paradas'} · a las {formatTime(alightTime)}
              </p>
            </Step>,
          ];
        })}
      </ol>
      <Button className="w-full" onClick={onMap}>
        <MapIcon aria-hidden="true" className="size-5" />
        Ver el trayecto en el mapa
      </Button>
    </>
  );
}

type StepProps = {
  node: ReactNode;
  line: 'walk' | 'bus' | null;
  color?: string | undefined;
  last: boolean;
  children: ReactNode;
};

function Step({ node, line, color, last, children }: StepProps) {
  return (
    <li className="relative grid grid-cols-[2.75rem_1fr] gap-3 pb-5">
      {!last && line && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-10 bottom-0 left-[1.3rem]',
            line === 'walk'
              ? 'border-l-2 border-dotted border-muted-foreground'
              : 'w-[3px] rounded-full',
          )}
          // Official line color: data from the GTFS.
          style={line === 'bus' && color ? { backgroundColor: color } : undefined}
        />
      )}
      <span className="flex h-10 items-center justify-center">{node}</span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

export function optionKey(option: PlanOption): string {
  return option.legs.map(legKey).join('>');
}

function legKey(leg: PlanLeg): string {
  return leg.kind === 'bus'
    ? `${leg.trip.id}:${String(leg.board)}`
    : `walk:${String(leg.from.lat)},${String(leg.from.lon)}`;
}

export function leaveText(leave: number, now: number): string {
  const seconds = leave - now;
  if (seconds < 60) return 'Salir ahora';
  if (seconds < 3600) return `Salir en ${formatMinutes(seconds)}`;
  return `Salir a las ${formatTime(leave)}`;
}
