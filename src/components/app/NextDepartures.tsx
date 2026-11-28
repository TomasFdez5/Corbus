// "Siguientes autobuses": the next scheduled passes by a stop, for when the live board is empty.
import type { Network } from '@/domain/network';
import { localGtfsDate } from '@/domain/serviceTime';
import { formatTime, TIME_ZONE } from '@/domain/timeFormat';
import type { Departure } from '@/domain/timetable';

import LineBadge from './LineBadge';

type Props = {
  departures: readonly Departure[];
  network: Network;
  now: number;
  /** The schedules are still downloading. */
  loading: boolean;
};

export default function NextDepartures({ departures, network, now, loading }: Props) {
  if (departures.length === 0) {
    return (
      <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
        {loading
          ? 'Buscando los siguientes horarios…'
          : 'No hay más autobuses programados para hoy ni para mañana.'}
      </p>
    );
  }
  const today = localGtfsDate(now, TIME_ZONE);
  return (
    <div>
      <h2 className="border-t border-border bg-muted px-4 py-2 text-sm font-semibold text-muted-foreground">
        Siguientes autobuses
      </h2>
      <ul>
        {departures.map((departure) => {
          const day = localGtfsDate(departure.time, TIME_ZONE) === today ? 'Hoy' : 'Mañana';
          return (
            <li
              key={`${departure.tripId}@${String(departure.time)}`}
              className="flex min-h-16 items-center gap-3 border-t border-border px-4 py-3"
            >
              <LineBadge route={network.routes[departure.routeIndex]} />
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-snug font-semibold text-pretty">
                  {departure.headsign}
                </span>
                <span className="mt-0.5 block text-sm font-semibold text-muted-foreground">
                  Programado · {day}
                </span>
              </span>
              <span className="font-heading text-eta leading-none font-extrabold tabular-nums">
                {formatTime(departure.time)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
