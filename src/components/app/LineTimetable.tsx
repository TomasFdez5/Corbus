// "Horarios de hoy": today's times of one line at one stop, from the loaded day.
import { useEffect, useRef, useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import type { LoadedDay } from '@/domain/fleet';
import type { Network, NetworkRoute } from '@/domain/network';
import { formatTime } from '@/domain/timeFormat';
import { lineDirections, lineTimetable } from '@/domain/timetable';
import { cn } from '@/lib/utils';

import DirectionPicker from './DirectionPicker';
import { SectionTitle } from './chrome';

type Props = {
  route: NetworkRoute;
  network: Network;
  /** Today's service day; undefined when there is none, null while it loads. */
  day: LoadedDay | null | undefined;
  now: number;
  /** The stop the times are about: the rider's own. */
  stop: number;
  /** The direction to show when the caller already lets the rider pick it. */
  direction?: 0 | 1 | undefined;
  /** Hides the title when the surrounding screen already says what the times are. */
  untitled?: boolean;
};

export default function LineTimetable({
  route,
  network,
  day,
  now,
  stop,
  direction: fixedDirection,
  untitled = false,
}: Props) {
  const [picked, setPicked] = useState<0 | 1 | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Only the directions that board at the stop are of interest.
  const directions = day
    ? lineDirections(day, route.index).filter((each) => each.stops.includes(stop))
    : [];
  const wanted = fixedDirection ?? picked;
  const current = directions.find((each) => each.direction === wanted) ?? directions[0];
  const times = day && current ? lineTimetable(day, route.index, current.direction, stop) : [];
  const next = times.findIndex((time) => time >= now);
  const titleId = `horarios-${route.slug}`;

  // Only the list scrolls to the next time, never the panel or the page around it.
  useEffect(() => {
    const list = listRef.current;
    const item = next < 0 ? null : list?.children[next];
    if (!list || !(item instanceof HTMLElement)) return;
    list.scrollTop = item.offsetTop - list.offsetTop - list.clientHeight / 2 + item.offsetHeight;
  }, [next, current?.direction]);

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2.5">
      <SectionTitle as="h3" id={titleId} className={cn('mb-0', untitled && 'sr-only')}>
        {`Horarios de hoy · ${network.stops[stop]?.name ?? ''}`}
      </SectionTitle>
      {day === null ? (
        <div className="flex flex-col gap-2" aria-label="Cargando horarios">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !current ? (
        <p className="text-base">Sin servicio hoy</p>
      ) : (
        <>
          {fixedDirection === undefined && directions.length > 1 && (
            <DirectionPicker
              directions={directions}
              value={current.direction}
              onChange={setPicked}
            />
          )}
          {fixedDirection === undefined && directions.length === 1 && (
            <p className="text-base font-semibold">hacia {current.headsign}</p>
          )}
          {times.length === 0 ? (
            <p className="text-base">Sin servicio hoy</p>
          ) : (
            <ol
              ref={listRef}
              aria-label="Horas de paso de hoy"
              className="grid max-h-48 grid-cols-4 gap-1 overflow-y-auto overscroll-contain rounded-lg bg-muted p-1.5 sm:grid-cols-5"
            >
              {times.map((time, index) => (
                <li
                  key={`${String(time)}-${String(index)}`}
                  aria-current={index === next ? 'time' : undefined}
                  className={cn(
                    'rounded-md py-1.5 text-center text-base tabular-nums',
                    index === next
                      ? 'bg-primary font-bold text-primary-foreground'
                      : next < 0 || index < next
                        ? 'text-muted-foreground'
                        : 'font-semibold text-foreground',
                  )}
                >
                  {index === next && <span className="sr-only">Siguiente: </span>}
                  {formatTime(time)}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
