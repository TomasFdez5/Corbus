// A line's timetable at one stop for a service day, from the day's schedule the app already loaded.
import type { LoadedDay } from './fleet.ts';
import type { Trip } from './network.ts';

export type LineDirection = {
  direction: 0 | 1;
  /** Most common headsign of the direction's trips. */
  headsign: string;
  /** Boardable stop indexes of its most common stop sequence, in order, without repeats. */
  stops: number[];
};

/**
 * Epoch seconds at which the line's trips in one direction can be boarded at a stop. A stop a trip
 * visits twice (loops) counts twice; a trip's last stop is drop-off only and does not count.
 * @param {LoadedDay} day - Loaded service day; its start turns service seconds (even past 24:00) into epochs.
 * @param {number} routeIndex - Route index in the network.
 * @param {0 | 1} direction - GTFS direction id.
 * @param {number} stopIndex - Stop index in the network.
 * @returns {number[]} Sorted epoch seconds.
 */
export function lineTimetable(
  day: LoadedDay,
  routeIndex: number,
  direction: 0 | 1,
  stopIndex: number,
): number[] {
  const times: number[] = [];
  for (const trip of lineTrips(day, routeIndex, direction)) {
    for (let position = 0; position < trip.stops.length - 1; position++) {
      const time = trip.times[position];
      if (trip.stops[position] === stopIndex && time !== undefined) times.push(day.start + time);
    }
  }
  return times.sort((a, b) => a - b);
}

/** A scheduled pass of a bus by a stop. */
export type Departure = {
  tripId: string;
  /** Route index in the network. */
  routeIndex: number;
  headsign: string;
  /** Epoch seconds. */
  time: number;
};

/**
 * The next scheduled passes by a stop, across every line and direction. Unlike the live board it
 * is not limited to the next hour, so it answers "when is the next one" at night too.
 * @param {readonly LoadedDay[]} days - Service days to look into, in any order (e.g. today and tomorrow).
 * @param {number} stopIndex - Stop index in the network.
 * @param {number} now - Epoch seconds; passes before it are left out.
 * @param {number} limit - Most passes returned.
 * @returns {Departure[]} Sorted by time.
 */
export function nextDepartures(
  days: readonly LoadedDay[],
  stopIndex: number,
  now: number,
  limit: number,
): Departure[] {
  const departures: Departure[] = [];
  for (const day of days) {
    for (const trip of day.schedule.trips) {
      // A trip's last stop is drop-off only.
      for (let position = 0; position < trip.stops.length - 1; position++) {
        const offset = trip.times[position];
        if (trip.stops[position] !== stopIndex || offset === undefined) continue;
        const time = day.start + offset;
        if (time >= now) {
          departures.push({
            tripId: trip.id,
            routeIndex: trip.route,
            headsign: trip.headsign,
            time,
          });
        }
      }
    }
  }
  return departures.sort((a, b) => a.time - b.time).slice(0, limit);
}

/** The directions the line runs on the day, direction 0 first; empty without service. */
export function lineDirections(day: LoadedDay, routeIndex: number): LineDirection[] {
  return ([0, 1] as const).flatMap((direction): LineDirection[] => {
    const trips = lineTrips(day, routeIndex, direction);
    const sequence = mostCommon(trips, (trip) => trip.stops.join(','));
    const headsign = mostCommon(trips, (trip) => trip.headsign);
    if (!sequence || !headsign) return [];
    return [
      {
        direction,
        headsign: headsign.headsign,
        stops: [...new Set(sequence.stops.slice(0, -1))],
      },
    ];
  });
}

function lineTrips(day: LoadedDay, routeIndex: number, direction: 0 | 1): Trip[] {
  return day.schedule.trips.filter(
    (trip) => trip.route === routeIndex && trip.direction === direction,
  );
}

/** The first trip with the most frequent key; undefined for no trips. */
function mostCommon(trips: readonly Trip[], key: (trip: Trip) => string): Trip | undefined {
  const counts = new Map<string, { trip: Trip; count: number }>();
  for (const trip of trips) {
    const entry = counts.get(key(trip));
    if (entry) entry.count++;
    else counts.set(key(trip), { trip, count: 1 });
  }
  let best: { trip: Trip; count: number } | undefined;
  for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry;
  return best?.trip;
}
