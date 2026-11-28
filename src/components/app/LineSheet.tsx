// A line as its printed sheet at the stops tells it: number and name, its stops one way or the
// other on a line of its color (with the buses running now), and how often it runs each kind of day.
import { BusFront, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { LineAlert } from '@/domain/alerts';
import { busNextStop, type BusView } from '@/domain/fleet';
import { DAY_TYPES, formatGap, type DayType } from '@/domain/lineSummary';
import type { Network, NetworkRoute } from '@/domain/network';
import { formatMinutes, formatServiceTime } from '@/domain/timeFormat';
import { cn } from '@/lib/utils';

import { FOCUS, ScreenTitle, SectionTitle } from './chrome';
import DirectionPicker from './DirectionPicker';
import LineBadge from './LineBadge';
import { DetourAlert } from './notices';

const DAY_LABELS: Record<DayType, string> = {
  0: 'Laborables',
  1: 'Sábados',
  2: 'Domingos y festivos',
};

type Props = {
  route: NetworkRoute;
  network: Network;
  /** The line's buses running now. */
  buses: readonly BusView[];
  alerts: readonly LineAlert[];
  /** Whether the line runs today at all. */
  served: boolean;
  /** Today's kind of day, highlighted in the timetable. */
  today: DayType;
  /** The stop the rider came from: the sheet opens in its direction and marks it. */
  focusStop?: number | undefined;
  now: number;
  onStop: (stopIndex: number) => void;
  onFollow: (busKey: string) => void;
  /** Back to every line, when the screen has no header of its own for it. */
  onClose?: (() => void) | undefined;
};

export default function LineSheet({
  route,
  network,
  buses,
  alerts,
  served,
  today,
  focusStop,
  now,
  onStop,
  onFollow,
  onClose,
}: Props) {
  // From a stop, the direction that boards there (it is the last stop of the other one).
  const stopDirection =
    focusStop === undefined
      ? undefined
      : route.directions.find(
          ({ stops }) => stops.includes(focusStop) && stops[stops.length - 1] !== focusStop,
        )?.direction;
  const [picked, setPicked] = useState<0 | 1 | null>(stopDirection ?? null);
  const way = route.directions.find(({ direction }) => direction === picked) ?? route.directions[0];
  const head = way ? network.stops[way.stops[0] ?? -1] : undefined;

  // Each running bus of this way, at the stop it is heading to, with when it gets there.
  const busesAt = new Map<number, { bus: BusView; seconds: number }[]>();
  if (way) {
    for (const bus of buses) {
      if (bus.trip?.direction !== way.direction) continue;
      const next = busNextStop(bus, network);
      const stopIndex = next === null ? undefined : bus.trip.stops[next];
      if (next === null || stopIndex === undefined || !way.stops.includes(stopIndex)) continue;
      const arrival = (bus.dayStart ?? 0) + (bus.trip.times[next] ?? 0) + (bus.delay ?? 0);
      const list = busesAt.get(stopIndex) ?? [];
      list.push({ bus, seconds: arrival - now });
      busesAt.set(stopIndex, list);
    }
  }

  return (
    <>
      <header className="flex items-start gap-3">
        <LineBadge route={route} size="xl" />
        <div className="min-w-0 flex-1">
          <ScreenTitle as="h2">{route.longName}</ScreenTitle>
          {!served && <p className="mt-1 text-base font-semibold">Sin servicio hoy</p>}
        </div>
        {onClose && (
          <Button variant="ghost" size="icon" aria-label="Cerrar la línea" onClick={onClose}>
            <X aria-hidden="true" className="size-5" />
          </Button>
        )}
      </header>

      {alerts.map((alert) => (
        <DetourAlert key={`${alert.title}|${alert.text}`} alert={alert} collapsible />
      ))}

      {route.directions.length > 1 && way && (
        <DirectionPicker directions={route.directions} value={way.direction} onChange={setPicked} />
      )}

      {way && (
        <section aria-labelledby="linea-paradas">
          <SectionTitle as="h3" id="linea-paradas">
            {route.directions.length > 1 ? 'Paradas' : `Paradas · hacia ${way.headsign}`}
          </SectionTitle>
          <ol className="overflow-hidden rounded-xl border border-border bg-card py-2">
            {way.stops.map((stopIndex, position) => {
              const stop = network.stops[stopIndex];
              if (!stop) return null;
              const terminal = position === 0 || position === way.stops.length - 1;
              const last = position === way.stops.length - 1;
              return (
                <li key={`${String(stopIndex)}-${String(position)}`} className="relative">
                  {/* The line of the route's color: over the rows' hover fill, under the stop dots. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute left-[1.625rem] z-10 w-1 -translate-x-1/2',
                      position === 0 ? 'top-1/2' : 'top-0',
                      last ? 'bottom-1/2' : 'bottom-0',
                    )}
                    // Official line color: data from the GTFS.
                    style={{ backgroundColor: route.color }}
                  />
                  {busesAt.get(stopIndex)?.map(({ bus, seconds }) => (
                    <button
                      key={bus.key}
                      type="button"
                      className={cn(
                        'relative flex min-h-11 w-full items-center gap-3 pr-3 pl-4 text-left text-base font-semibold hover:bg-muted',
                        FOCUS,
                      )}
                      onClick={() => {
                        onFollow(bus.key);
                      }}
                    >
                      <span
                        className="z-20 inline-flex size-5.5 shrink-0 items-center justify-center rounded-full ring-2 ring-card"
                        // Official line color: data from the GTFS.
                        style={{ backgroundColor: route.color, color: route.textColor }}
                      >
                        <BusFront aria-hidden="true" className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        Autobús {seconds < 60 ? 'llegando' : `a ${formatMinutes(seconds)}`}
                        <span className="text-muted-foreground">
                          {' · '}
                          {bus.live ? 'en directo' : 'según horario'}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                    </button>
                  ))}
                  <button
                    type="button"
                    className={cn(
                      'relative flex min-h-11 w-full items-center gap-3 pr-3 pl-4 text-left hover:bg-muted',
                      stopIndex === focusStop && 'bg-muted',
                      FOCUS,
                    )}
                    onClick={() => {
                      onStop(stopIndex);
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'z-20 shrink-0 rounded-full border-[3px] bg-card',
                        terminal ? 'mx-0 size-5.5' : 'mx-1 size-3.5',
                      )}
                      // Official line color: data from the GTFS.
                      style={{ borderColor: route.color }}
                    />
                    <span
                      className={cn(
                        'min-w-0 flex-1 leading-tight',
                        terminal ? 'font-extrabold' : 'font-medium',
                      )}
                    >
                      {stop.name}
                    </span>
                    {stopIndex === focusStop && (
                      <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-sm font-bold text-primary-foreground">
                        Parada consultada
                      </span>
                    )}
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      <span className="sr-only">Parada </span>
                      {stop.id}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {way && (
        <section aria-labelledby="linea-frecuencias">
          <SectionTitle as="h3" id="linea-frecuencias">
            Frecuencias{head && ` · salidas desde ${head.name}`}
          </SectionTitle>
          <dl className="overflow-hidden rounded-xl border border-border bg-card">
            {DAY_TYPES.map((type) => {
              const frequency = way.frequencies[type] ?? null;
              const isToday = type === today;
              return (
                <div
                  key={type}
                  className={cn(
                    'flex items-center gap-3 border-t border-border px-4 py-2.5 first:border-t-0',
                    isToday && 'bg-muted',
                  )}
                >
                  <dt className="min-w-0 flex-1 font-bold">
                    {DAY_LABELS[type]}
                    {isToday && (
                      <span className="ml-1.5 text-base font-semibold text-muted-foreground">
                        · hoy
                      </span>
                    )}
                  </dt>
                  <dd className="shrink-0 text-right tabular-nums">
                    {frequency ? (
                      <>
                        <span className="block font-semibold">
                          de {formatServiceTime(frequency.first)} a{' '}
                          {formatServiceTime(frequency.last)}
                        </span>
                        {formatGap(frequency) !== '' && (
                          <span className="block text-base text-muted-foreground">
                            {formatGap(frequency)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Sin servicio</span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-2 text-base text-muted-foreground">
            Horario habitual. Puede cambiar en fechas especiales.
          </p>
        </section>
      )}
    </>
  );
}
